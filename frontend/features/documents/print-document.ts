'use client';

/** Print an isolated copy, so dialogs, hidden tabs and the app shell cannot leak into the PDF. */
export async function printDocument(source: HTMLElement) {
  const frame = document.createElement('iframe');
  frame.title = 'Bản in tài liệu';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '210mm',
    height: '297mm',
    border: '0',
  });
  document.body.appendChild(frame);
  try {
    const target = frame.contentDocument;
    const printWindow = frame.contentWindow;
    if (!target || !printWindow) throw new Error('Không mở được bản in.');
    target.documentElement.lang = 'vi';
    target.title =
      source.querySelector('.print-document')?.getAttribute('aria-label') || document.title;
    const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')];
    await Promise.all(
      styles.map(
        (style) =>
          new Promise<void>((resolve, reject) => {
            const clone = style.cloneNode(true) as HTMLElement;
            if (clone.tagName === 'LINK') {
              const timeout = window.setTimeout(
                () => reject(new Error('Tải kiểu trình bày bản in quá lâu. Vui lòng thử lại.')),
                20000,
              );
              clone.onload = () => {
                window.clearTimeout(timeout);
                resolve();
              };
              clone.onerror = () => {
                window.clearTimeout(timeout);
                reject(new Error('Không tải được phông hoặc kiểu trình bày bản in.'));
              };
            }
            target.head.appendChild(clone);
            if (clone.tagName !== 'LINK') resolve();
          }),
      ),
    );
    source
      .querySelectorAll('.print-document')
      .forEach((paper) => target.body.appendChild(paper.cloneNode(true)));
    if (!target.body.querySelector('.print-document')) throw new Error('Chưa có tài liệu để in.');
    await target.fonts.ready;
    const cleanup = () => frame.remove();
    printWindow.addEventListener('afterprint', cleanup, { once: true });
    printWindow.focus();
    printWindow.print();
    window.setTimeout(cleanup, 120000);
  } catch (error) {
    frame.remove();
    throw error;
  }
}
