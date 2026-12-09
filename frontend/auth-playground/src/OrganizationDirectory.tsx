import { useEffect, useId, useRef, useState } from 'react';
import type {
  AuthError,
  OrganizationPosition,
  OrganizationPositionStatus,
  OrganizationUnit,
  OrganizationUnitStatus,
  Payload,
} from './api';
import { Feedback, Field, Form, OptionField } from './forms';

const unitLabels = {
  COMPANY: 'Công ty',
  DIVISION: 'Khối',
  DEPARTMENT: 'Phòng ban',
  TEAM: 'Nhóm',
};
const unitTypes = Object.keys(unitLabels) as OrganizationUnit['type'][];
const positionLabels = {
  STAFF: 'Nhân viên',
  LEADER: 'Trưởng nhóm',
  MANAGER: 'Quản lý',
  EXECUTIVE: 'Điều hành',
} satisfies Record<OrganizationPosition['type'], string>;
const positionTypeOptions = Object.entries(positionLabels).map(([id, name]) => ({
  id,
  name,
}));
const statusLabels = {
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  LOCKED: 'Đã khóa',
};

type UnitNode = { unit: OrganizationUnit; children: UnitNode[] };

export type UnitFormSelection =
  { kind: 'create' } | { kind: 'edit' | 'status'; unit: OrganizationUnit };

export type PositionFormSelection =
  | { kind: 'create' }
  | { kind: 'edit' | 'status'; position: OrganizationPosition };

function buildUnitTree(units: OrganizationUnit[]) {
  const sortedUnits = [...units].sort(
    (left, right) =>
      left.name.localeCompare(right.name, 'vi') ||
      left.id.localeCompare(right.id),
  );
  const ids = new Set(units.map((unit) => unit.id));
  const childrenByParent = new Map<string | null, OrganizationUnit[]>();
  for (const unit of sortedUnits) {
    const parentId =
      unit.parentId && ids.has(unit.parentId) ? unit.parentId : null;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(unit);
    childrenByParent.set(parentId, children);
  }

  const visited = new Set<string>();
  function visit(unit: OrganizationUnit): UnitNode {
    visited.add(unit.id);
    const children = (childrenByParent.get(unit.id) ?? [])
      .filter((child) => !visited.has(child.id))
      .map(visit);
    return { unit, children };
  }

  const roots = (childrenByParent.get(null) ?? []).map(visit);
  for (const unit of sortedUnits) {
    if (!visited.has(unit.id)) roots.push(visit(unit));
  }
  return roots;
}

function DirectoryStatus({ status }: { status: OrganizationPositionStatus }) {
  return (
    <span className="directory-status" data-status={status}>
      {statusLabels[status]}
    </span>
  );
}

function statusAction(status: OrganizationPositionStatus) {
  return status === 'ACTIVE' ? 'Ngừng hoạt động' : 'Kích hoạt lại';
}

function UnitTree({
  nodes,
  onOpenUnitForm,
}: {
  nodes: UnitNode[];
  onOpenUnitForm?: (form: UnitFormSelection) => void;
}) {
  return (
    <ul className="organization-tree">
      {nodes.map(({ unit, children }) => (
        <li key={unit.id}>
          <div className="organization-unit">
            <div>
              <strong>{unit.name}</strong>
              <p>{unitLabels[unit.type]}</p>
            </div>
            <div className="organization-unit-actions">
              <DirectoryStatus status={unit.status} />
              {onOpenUnitForm && (
                <>
                  <button
                    type="button"
                    className="secondary"
                    aria-label={'Sửa ' + unit.name}
                    onClick={() => onOpenUnitForm({ kind: 'edit', unit })}
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    aria-label={statusAction(unit.status) + ' ' + unit.name}
                    onClick={() => onOpenUnitForm({ kind: 'status', unit })}
                  >
                    {statusAction(unit.status)}
                  </button>
                </>
              )}
            </div>
          </div>
          {children.length > 0 && (
            <UnitTree nodes={children} onOpenUnitForm={onOpenUnitForm} />
          )}
        </li>
      ))}
    </ul>
  );
}

function UnitForm({
  units,
  editing,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  units: OrganizationUnit[];
  editing?: OrganizationUnit;
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  const [selectedType, setSelectedType] = useState<string>(editing?.type ?? '');
  const [selectedParentId, setSelectedParentId] = useState(
    editing?.parentId ?? '',
  );
  const typeIndex = unitTypes.findIndex((type) => type === selectedType);
  const unitsById = new Map(units.map((unit) => [unit.id, unit]));

  function isAvailableParent(unit: OrganizationUnit) {
    const visited = new Set(editing ? [editing.id] : []);
    let ancestor: OrganizationUnit | undefined = unit;
    while (ancestor) {
      if (visited.has(ancestor.id)) return false;
      visited.add(ancestor.id);
      ancestor = ancestor.parentId
        ? unitsById.get(ancestor.parentId)
        : undefined;
    }
    return true;
  }

  const parents = units.filter(
    (unit) =>
      unit.id === selectedParentId ||
      (unit.status === 'ACTIVE' &&
        (typeIndex === -1 || unitTypes.indexOf(unit.type) < typeIndex) &&
        isAvailableParent(unit)),
  );

  return (
    <section
      className="concurrent-assignment-form"
      aria-labelledby="unit-form-title"
    >
      <div className="directory-toolbar">
        <h3 id="unit-form-title">{editing ? 'Sửa đơn vị' : 'Tạo đơn vị'}</h3>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
      </div>
      <Form label="Lưu đơn vị" busy={busy} error={error} onSubmit={onSubmit}>
        <Field
          name="name"
          label="Tên đơn vị"
          defaultValue={editing?.name}
          error={error?.fields.name}
          autoFocus={editing !== undefined}
        />
        <div className="provisioning-selects">
          <OptionField
            name="type"
            label="Loại đơn vị"
            value={selectedType}
            onChange={setSelectedType}
            options={unitTypes.map((id) => ({
              id,
              name: unitLabels[id],
            }))}
            error={error?.fields.type}
          />
          <OptionField
            name="parentId"
            label="Đơn vị cha"
            options={parents}
            value={selectedParentId}
            onChange={setSelectedParentId}
            error={error?.fields.parentId}
            required={false}
            emptyLabel="Không có đơn vị cha"
          />
        </div>
        <p>Đơn vị cha phải ở cấp cao hơn. Có thể bỏ qua cấp.</p>
      </Form>
    </section>
  );
}

function OrganizationStatusForm({
  title,
  name,
  modal = false,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  title: string;
  name: string;
  modal?: boolean;
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  const section = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    if (modal && element) {
      if (!element.open) element.showModal();
      return () => element.close();
    }
    section.current?.focus();
  }, [modal]);

  const content = (
    <>
      <div className="directory-toolbar">
        <div>
          <h3 id={titleId}>{title}</h3>
          <p>{name}</p>
        </div>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
      </div>
      <Form label="Xác nhận" busy={busy} error={error} onSubmit={onSubmit}>
        {null}
      </Form>
    </>
  );

  return modal ? (
    <dialog
      ref={dialog}
      className="position-status-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="position-status-dialog-content">{content}</div>
    </dialog>
  ) : (
    <section
      ref={section}
      tabIndex={-1}
      className="concurrent-assignment-form"
      aria-labelledby={titleId}
    >
      {content}
    </section>
  );
}

function PositionForm({
  editing,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  editing?: OrganizationPosition;
  busy: boolean;
  error?: AuthError;
  onClose: () => void;
  onSubmit: (payload: Payload) => Promise<void>;
}) {
  return (
    <section
      className="concurrent-assignment-form"
      aria-labelledby="position-form-title"
    >
      <div className="directory-toolbar">
        <h3 id="position-form-title">
          {editing ? 'Sửa chức danh' : 'Tạo chức danh'}
        </h3>
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Hủy
        </button>
      </div>
      <Form label="Lưu chức danh" busy={busy} error={error} onSubmit={onSubmit}>
        <Field
          name="name"
          label="Tên chức danh"
          defaultValue={editing?.name}
          error={error?.fields.name}
          autoFocus
        />
        <OptionField
          name="type"
          label="Loại chức danh"
          options={positionTypeOptions}
          defaultValue={editing?.type}
          error={error?.fields.type}
        />
      </Form>
    </section>
  );
}

export function OrganizationDirectory({
  units,
  positions,
  busy,
  error,
  onReload,
  message,
  unitForm,
  onOpenUnitForm,
  onCloseUnitForm,
  onSaveUnit,
  positionForm,
  onOpenPositionForm,
  onClosePositionForm,
  onSavePosition,
}: {
  units?: OrganizationUnit[];
  positions?: OrganizationPosition[];
  busy: boolean;
  error?: AuthError;
  onReload: () => Promise<void>;
  message: string;
  unitForm?: UnitFormSelection;
  onOpenUnitForm: (form: UnitFormSelection) => void;
  onCloseUnitForm: () => void;
  onSaveUnit: (payload: Payload) => Promise<void>;
  positionForm?: PositionFormSelection;
  onOpenPositionForm: (form: PositionFormSelection) => void;
  onClosePositionForm: () => void;
  onSavePosition: (payload: Payload) => Promise<void>;
}) {
  const formOpen = unitForm !== undefined || positionForm !== undefined;
  return (
    <div className="organization-directory" aria-busy={busy}>
      <Feedback error={formOpen ? undefined : error} message={message} />
      {busy && !formOpen && <p role="status">Đang tải cơ cấu tổ chức…</p>}
      {!busy && !formOpen && error?.status !== 403 && (
        <div className="directory-toolbar">
          <button
            type="button"
            className="secondary"
            onClick={() => void onReload()}
          >
            Tải lại
          </button>
        </div>
      )}
      {units && (
        <section
          className="card organization-panel"
          aria-labelledby="organization-units-title"
        >
          <div className="directory-toolbar">
            <h2 id="organization-units-title">Đơn vị tổ chức</h2>
            {!formOpen && (
              <button
                type="button"
                className="secondary"
                onClick={() => onOpenUnitForm({ kind: 'create' })}
                disabled={busy}
              >
                Tạo đơn vị
              </button>
            )}
          </div>
          {unitForm?.kind === 'status' ? (
            <OrganizationStatusForm
              title={statusAction(unitForm.unit.status) + ' đơn vị'}
              name={unitForm.unit.name}
              busy={busy}
              error={error}
              onClose={onCloseUnitForm}
              onSubmit={onSaveUnit}
            />
          ) : (
            unitForm && (
              <UnitForm
                units={units}
                editing={unitForm.kind === 'edit' ? unitForm.unit : undefined}
                busy={busy}
                error={error}
                onClose={onCloseUnitForm}
                onSubmit={onSaveUnit}
              />
            )
          )}
          {units.length ? (
            <UnitTree
              nodes={buildUnitTree(units)}
              onOpenUnitForm={busy || formOpen ? undefined : onOpenUnitForm}
            />
          ) : (
            <p>Chưa có đơn vị tổ chức.</p>
          )}
        </section>
      )}
      {positions && (
        <section
          className="card organization-panel"
          aria-labelledby="organization-positions-title"
        >
          <div className="directory-toolbar">
            <h2 id="organization-positions-title">Chức danh</h2>
            {!formOpen && (
              <button
                type="button"
                className="secondary"
                onClick={() => onOpenPositionForm({ kind: 'create' })}
                disabled={busy}
              >
                Tạo chức danh
              </button>
            )}
          </div>
          {positionForm?.kind === 'status' ? (
            <OrganizationStatusForm
              title={statusAction(positionForm.position.status) + ' chức danh'}
              name={positionForm.position.name}
              modal
              busy={busy}
              error={error}
              onClose={onClosePositionForm}
              onSubmit={onSavePosition}
            />
          ) : (
            positionForm && (
              <PositionForm
                editing={
                  positionForm.kind === 'edit' ? positionForm.position : undefined
                }
                busy={busy}
                error={error}
                onClose={onClosePositionForm}
                onSubmit={onSavePosition}
              />
            )
          )}
          {positions.length ? (
            <div className="directory-table-wrap">
              <table
                className="directory-table"
                aria-labelledby="organization-positions-title"
              >
                <thead>
                  <tr>
                    <th scope="col">Tên chức danh</th>
                    <th scope="col">Loại</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((position) => (
                    <tr key={position.id}>
                      <th scope="row">{position.name}</th>
                      <td>{positionLabels[position.type]}</td>
                      <td>
                        <DirectoryStatus status={position.status} />
                      </td>
                      <td>
                        <div className="organization-unit-actions">
                          <button
                            type="button"
                            className="secondary"
                            aria-label={'Sửa ' + position.name}
                            onClick={() =>
                              onOpenPositionForm({ kind: 'edit', position })
                            }
                            disabled={busy || formOpen}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="secondary"
                          aria-label={
                            statusAction(position.status) + ' ' + position.name
                          }
                            onClick={() =>
                              onOpenPositionForm({ kind: 'status', position })
                            }
                            disabled={busy || formOpen}
                          >
                            {statusAction(position.status)}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>Chưa có chức danh.</p>
          )}
        </section>
      )}
    </div>
  );
}
