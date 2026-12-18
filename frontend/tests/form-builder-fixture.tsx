import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { FormBuilder } from '../features/forms/components/form-builder';
import { SessionContext } from '../features/auth/hooks/use-session';
import { setApiAssignment } from '../lib/api/client';
import '../app/globals.css';

const aiFixture = new URLSearchParams(location.search).get('fixture') === 'ai';
const actor = {
  userId: 'test',
  assignmentId: 'test',
  fullName: 'Người thiết kế',
  email: 'test@example.test',
  unitId: 'unit',
  unitName: 'Phòng vận hành',
  positionName: 'Chuyên viên',
  roles: [],
  permissions: {
    FORM_CREATE: ['ORGANIZATION'],
    ...(aiFixture ? {} : { FORM_PUBLISH: ['ORGANIZATION'] }),
  },
};
setApiAssignment(actor.assignmentId);
// Existing sessions may carry the previous setting that hid navigation on entry.
sessionStorage.setItem(
  'orva:form-studio-layout',
  JSON.stringify({
    components: true,
    properties: true,
    navigation: false,
  }),
);
const libraryTemplate = {
  id: 'library-travel',
  name: 'Đề nghị công tác từ thư viện',
  code: 'LIB-CT',
  fields: [
    {
      key: 'expenses',
      label: 'Số tiền',
      type: 'NUMBER',
      options: [],
      fullWidth: true,
      isRequired: true,
    },
  ],
  printConfig: {
    layout: 'business',
    signatures: ['Người lập', 'Quản lý', 'Kế toán', 'Người duyệt'],
  },
};
let saveRequests = 0;
const realFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  if (aiFixture) {
    if (String(input).endsWith('/form-templates/target-units')) return Response.json({ data: [] });
    return realFetch(input, init);
  }
  if (String(input).endsWith('/form-templates') && init?.method === 'POST') {
    saveRequests++;
    const payload = JSON.parse(String(init.body));
    if (payload.fields.some((field: { label: string }) => !field.label.trim())) {
      return Response.json({ message: 'Nhãn trường không hợp lệ.' }, { status: 400 });
    }
    return Response.json({data:{ id: 'saved-template' }});
  }
  return new Response(
    JSON.stringify({data:String(input).endsWith('/form-templates/active') ? [libraryTemplate] :
      String(input).endsWith('/active/library-travel') ? libraryTemplate : []}),
    {
      headers: { 'content-type': 'application/json' },
    },
  );
};
const wait = () => new Promise((resolve) => setTimeout(resolve, 100));
function button(label: string) {
  const element = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (node) => node.textContent?.trim() === label || node.querySelector('b')?.textContent === label,
  );
  if (!element) throw new Error(`Missing button: ${label}`);
  return element;
}

async function exercise() {
  const checks: string[] = [];
  const check = (value: unknown, label: string) => {
    if (!value) throw new Error(label);
    checks.push(label);
  };
  const studio = document.querySelector<HTMLElement>('.form-studio')!;
  const focusToggle = studio.querySelector<HTMLButtonElement>('[aria-label="Chế độ tập trung"]')!;
  check(
    studio.dataset.navigationOpen === 'true' &&
      focusToggle.getAttribute('aria-pressed') === 'false',
    'navigation is visible on entry even with older session preferences',
  );
  focusToggle.click();
  await wait();
  check(
    studio.getAttribute('data-navigation-open') === 'false' &&
      focusToggle.getAttribute('aria-pressed') === 'true',
    'focus mode is opt-in',
  );
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await wait();
  check(
    studio.dataset.navigationOpen === 'true' && document.activeElement === focusToggle,
    'Escape restores navigation and returns focus to the toggle',
  );
  check(
    document.getElementById('studio-tab-fields')?.getAttribute('aria-selected') === 'true',
    'general form editor is the default',
  );
  check(
    document
      .querySelector('.studio-header')!
      .contains(document.querySelector('.studio-view-tabs')) &&
      !document.querySelector('.studio-view-bar'),
    'one top toolbar contains the design and print controls',
  );
  check(
    !document.querySelector('.builder-properties .document-config'),
    'field properties contain no document settings',
  );
  check(
    !document.querySelector('.document-preset-picker'),
    'business presets do not occupy the field properties',
  );
  document.getElementById('studio-tab-print')!.click();
  await wait();
  check(
    !!document.querySelector('.studio-print-settings') &&
      !!document.querySelector('.studio-print-preview .document-paper'),
    'print settings and live paper have a dedicated workspace',
  );
  check(!document.querySelector('.builder-properties'), 'print mode has no field-properties rail');
  const resizer = document.querySelector<HTMLElement>('.studio-print-resizer')!;
  const settings = document.querySelector<HTMLElement>('.studio-print-settings')!;
  const initialWidth = settings.getBoundingClientRect().width;
  resizer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await wait();
  check(
    settings.getBoundingClientRect().width === initialWidth + 16,
    'print settings column can be widened with the resize control',
  );
  resizer.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await wait();
  const economy = document.querySelector<HTMLInputElement>(
    '.document-decoration-settings input[type=checkbox]',
  )!;
  economy.click();
  await wait();
  check(
    !!document.querySelector('.document-paper.document-economy'),
    'black-and-white setting updates the paper',
  );
  document.querySelector<HTMLButtonElement>('[aria-label="Hoàn tác"]')!.click();
  await wait();
  check(
    !document.querySelector('.document-paper.document-economy'),
    'undo restores print settings',
  );
  document.getElementById('studio-tab-fields')!.click();
  await wait();
  check(
    button('Từ mẫu có sẵn').getBoundingClientRect().width > 0,
    'reference templates are accessible from the toolbar',
  );
  button('Từ mẫu có sẵn').click();
  await wait();
  check(
    !!document.querySelector('dialog[open]') &&
      document.querySelectorAll('.studio-reference-grid button').length === 1,
    'reference picker lists only templates returned by the library API',
  );
  button(libraryTemplate.name.toLocaleUpperCase('vi')).click();
  await wait();
  await wait();
  check(!document.querySelector('dialog[open]'), 'reference dialog closes after applying');
  check(
    document.querySelector<HTMLInputElement>('.studio-name-input')?.value.includes(libraryTemplate.name.toLocaleUpperCase('vi')),
    'reference may set the new form title',
  );
  document.getElementById('studio-tab-print')!.click();
  await wait();
  check(
    document.querySelector('.document-paper')?.textContent?.includes('Số tiền'),
    'copy preserves the number field from the library',
  );
  check(
    document.querySelectorAll('.document-signatures > div').length === 4,
    'travel reference has four configurable signature roles',
  );
  document.querySelector<HTMLInputElement>('.studio-print-settings input[value="formal"]')!.click();
  await wait();
  check(
    document.querySelectorAll('.document-signatures > div').length === 4,
    'changing paper columns preserves signature roles',
  );
  document.querySelector<HTMLButtonElement>('[aria-label="Hoàn tác"]')!.click();
  await wait();
  document.querySelector<HTMLButtonElement>('[aria-label="Hoàn tác"]')!.click();
  await wait();
  check(
    document.querySelector<HTMLInputElement>('.studio-name-input')?.value.includes('BIỂU MẪU MỚI'),
    'undo restores the title and fields after applying a reference',
  );
  document.getElementById('studio-tab-print')!.click();
  await wait();
  check(
    document.querySelectorAll('.document-paper .document-field').length === 0,
    'undo and switching modes preserve the blank general form',
  );
  check(
    document.documentElement.scrollWidth <= window.innerWidth,
    'merged toolbar does not overflow the viewport',
  );
  document.getElementById('studio-tab-fields')!.click();
  await wait();
  const sheet = document.querySelector<HTMLElement>('.builder-sheet')!;
  const palette = button('Văn bản ngắn');
  const tile = palette.getBoundingClientRect();
  const paper = sheet.getBoundingClientRect();
  const pointer = (type: string, x: number, y: number) => new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 9, pointerType: 'mouse', isPrimary: true,
    button: 0, clientX: x, clientY: y,
  });
  palette.dispatchEvent(pointer('pointerdown', tile.left + 10, tile.top + 10));
  window.dispatchEvent(pointer('pointermove', paper.left + 40, paper.top + 100));
  await wait();
  check(sheet.hasAttribute('data-drop-empty'), 'dragged component highlights the empty paper');
  window.dispatchEvent(pointer('pointerup', paper.left + 40, paper.top + 100));
  await wait();
  check(document.querySelectorAll('.builder-field').length === 1, 'dropping adds one field');
  function shortcut(shiftKey = false) {
    focusToggle.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'z', ctrlKey: true, shiftKey, bubbles: true, cancelable: true,
    }));
  }
  shortcut();
  await wait();
  check(!document.querySelector('.builder-field'), 'Ctrl+Z undoes the insertion');
  shortcut(true);
  await wait();
  check(document.querySelectorAll('.builder-field').length === 1, 'Ctrl+Shift+Z restores the insertion');
  document.querySelector<HTMLButtonElement>('[aria-label="Phóng to biểu mẫu"]')!.click();
  await wait();
  check(sheet.getBoundingClientRect().width > paper.width * 1.08, 'zoom scales the design paper');
  document.querySelector<HTMLButtonElement>('.studio-zoom-level')!.click();
  await wait();
  check(Math.abs(sheet.getBoundingClientRect().width - paper.width) < 1, 'zoom returns to 100%');
  function setFieldLabel(value: string) {
    const input = document.querySelector<HTMLInputElement>('.builder-properties fieldset input')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  setFieldLabel('   ');
  await wait();
  button('Xem trước').click();
  for (let attempt = 0; attempt < 10 && !document.querySelector('.document-preview-actions .primary'); attempt++) {
    await wait();
  }
  button('Lưu mẫu nháp').click();
  await wait();
  check(saveRequests === 0, 'a whitespace-only label is rejected before the save request');
  button('Sửa nhãn trường').click();
  await wait();
  const currentLabel = document.querySelector<HTMLInputElement>('.builder-properties fieldset input');
  check(
    document.activeElement === currentLabel && currentLabel?.getAttribute('aria-invalid') === 'true',
    'the preview returns focus to the invalid field label',
  );
  setFieldLabel('Họ và tên');
  await wait();
  button('Xem trước').click();
  await wait();
  button('Lưu mẫu nháp').click();
  await wait();
  check(saveRequests === 1, 'a corrected label can be submitted');
  return checks;
}
async function exerciseOverflow() {
  const checks: string[] = [];
  const check = (value: unknown, label: string) => {
    if (!value) throw new Error(label);
    checks.push(label);
  };
  const add = button('Văn bản dài');
  let smallestFailure = 0;
  for (let index = 1; index <= 50; index++) {
    add.click();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const sheet = document.querySelector<HTMLElement>('.builder-sheet')!;
    const last = document.querySelector<HTMLElement>('.builder-fields > :last-child')!;
    if (last.getBoundingClientRect().bottom > sheet.getBoundingClientRect().bottom + 1) {
      smallestFailure = index;
      break;
    }
  }
  check(
    !smallestFailure,
    `paper background must contain every field; first overflow at ${smallestFailure} long fields`,
  );
  check(document.querySelectorAll('.builder-field').length === 50, '50 fields can be added');
  check(add.disabled, 'adding beyond 50 fields is disabled');
  const canvas = document.querySelector<HTMLElement>('.builder-canvas')!;
  canvas.scrollTop = canvas.scrollHeight;
  await wait();
  const last = document.querySelector<HTMLElement>('.builder-fields > :last-child')!;
  check(
    last.getBoundingClientRect().bottom <= canvas.getBoundingClientRect().bottom + 1,
    'last field is reachable by scrolling the canvas',
  );
  const header = document.querySelector<HTMLElement>('.studio-header')!;
  check(header.getBoundingClientRect().top >= -1, 'top toolbar remains visible with many fields');
  document.querySelectorAll<HTMLButtonElement>('.builder-field .danger-text')[49].click();
  await wait();
  check(
    document.querySelectorAll('.builder-field').length === 49,
    'last field can be removed after scrolling',
  );
  return checks;
}
function Fixture() {
  useEffect(() => {
    void (async () => {
      await wait();
      await wait();
      const scenario =
        new URLSearchParams(location.search).get('test') ??
        (location.pathname.endsWith('/builder-overflow.html') ? 'overflow' : null);
      if (scenario) {
        try {
          const checks = scenario === 'overflow' ? await exerciseOverflow() : await exercise();
          document.body.dataset.builderReport = JSON.stringify({ ok: true, checks });
        } catch (error) {
          document.body.dataset.builderReport = JSON.stringify({ ok: false, error: error instanceof Error ? error.stack : String(error) });
        }
      } else if (location.pathname.endsWith('/builder-print.html'))
        document.getElementById('studio-tab-print')?.click();
    })();
  }, []);
  return (
    <SessionContext.Provider
      value={{
        actor,
        session: { actor, assignments: [] },
        signIn: () => {},
        refresh: async () => {},
        notify: () => {},
        notifyAuth: () => {},
        confirm: async () => true,
      }}
    >
      <FormBuilder />
    </SessionContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
