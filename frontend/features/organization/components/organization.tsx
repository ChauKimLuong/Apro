'use client';
import {
  Badge,
  Empty,
  ErrorBox,
  Loading,
  Modal,
  Pagination,
  Search,
} from '@/components/shared';
import { FilterSelect } from '@/components/shared/filter-controls';
import { DirectoryTableScroll } from '@/components/shared/directory-table-scroll';
import { HelpPopover } from '@/components/shared/help-popover';
import '@/components/shared/directory-page.css';
import { useAction } from '@/components/shared/use-action';
import { useSession } from '@/features/auth/hooks/use-session';
import { can } from '@/features/permissions/can';
import { loadOrganization, saveOrganizationEntry } from '../api';
import { useResource } from '@/lib/api/use-resource';
import { normalizeSearchText } from '@/lib/format/search-text';
import {
  TbBuildings as Buildings,
  TbCalendar as Calendar,
  TbChevronDown as ChevronDown,
  TbChevronRight as ChevronRight,
  TbCornerDownRight as CornerDownRight,
  TbDatabase as Database,
  TbPencil as PencilSimple,
  TbPlus as Plus,
  TbUsers as Users,
} from 'react-icons/tb';
import {OrgChart} from './org-chart';
import { Workplace } from './workplace';
import { useState } from 'react';
const unitTypes: Record<string, string> = {
  COMPANY: 'Công ty',
  DIVISION: 'Khối',
  DEPARTMENT: 'Phòng ban',
  TEAM: 'Nhóm',
};
const positionTypes: Record<string, string> = {
  EXECUTIVE: 'Điều hành',
  MANAGER: 'Quản lý',
  LEADER: 'Trưởng nhóm',
  STAFF: 'Nhân viên',
};
export function Organization() {
  const resource = useResource<any>('organization', loadOrganization),
    { actor } = useSession(),
    action = useAction();
  const [diagram,setDiagram]=useState(false);
  const [tree,setTree]=useState(true);
  const [selectedTab, setTab] = useState<'units' | 'positions' | 'schedule' | 'storage'>('units'),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [type, setType] = useState(''),
    [page, setPage] = useState(1),
    [editing, setEditing] = useState<any>(null);
  const editable = can(actor, 'ORGANIZATION_MANAGE');
  const canManageWorkplace = actor.permissions.ORGANIZATION_MANAGE?.includes('ORGANIZATION');
  const tab =
    (selectedTab === 'schedule' || selectedTab === 'storage') && !canManageWorkplace
      ? 'units'
      : selectedTab;
  const isWorkplaceTab = tab === 'schedule' || tab === 'storage';
  const query = normalizeSearchText(search.trim());
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const hierarchical = tree && tab === 'units' && !query && !type && !status;
  const unitsById = new Map<string, {name:string; parent_id?:string}>();
  const parents = new Set<string>();
  for (const unit of resource.data?.units ?? []) {
    unitsById.set(unit.id, unit);
    if (unit.parent_id) parents.add(unit.parent_id);
  }
  function hiddenByParent(id?: string) {
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      if (collapsed.has(id)) return true;
      seen.add(id);
      id = unitsById.get(id)?.parent_id;
    }
    return false;
  }
  function parentPath(parentId?:string) {
    const names:string[]=[];
    const seen=new Set<string>();
    while(parentId && !seen.has(parentId)){
      seen.add(parentId);
      const unit=unitsById.get(parentId);
      if(!unit) break;
      names.unshift(unit.name);
      parentId=unit.parent_id;
    }
    return names.join(' › ');
  }
  const rows = (resource.data?.[tab] || []).filter(
    (r: any) =>
      (!hierarchical || !hiddenByParent(r.parent_id)) &&
      normalizeSearchText([r.name,r.code, parentPath(r.parent_id)].join(' ')).includes(query) &&
      (!status || r.status === status) &&
      (!type || r.type === type),
  );
  if (hierarchical) {
    const path=(unit: typeof rows[number])=>[parentPath(unit.parent_id),unit.name].filter(Boolean).join(' › ');
    rows.sort((a: typeof rows[number],b: typeof rows[number])=>path(a).localeCompare(path(b),'vi'));
  }
  const activePage = Math.min(page, Math.max(1, Math.ceil(rows.length / 10)));
  const visibleRows = rows.slice((activePage - 1) * 10, activePage * 10);
  const hasFilters = Boolean(query || status || type);
  function clearFilters() {
    setSearch('');
    setStatus('');
    setType('');
    setPage(1);
  }
  function create() {
    action.setError('');
    setEditing(
      tab === 'units'
        ? {
            name: '',
            code: '',
            type: 'DEPARTMENT',
            status: 'ACTIVE',
            parentId: resource.data?.units.find((u: any) => u.type === 'COMPANY')?.id || '',
            kind: 'units',
          }
        : { name: '', code: '', type: 'STAFF', status: 'ACTIVE', rankLevel: 1, kind: 'positions' },
    );
  }
  const pageActions = (
    <>
      <HelpPopover label="Cách quản lý cơ cấu tổ chức">
        Quản lý đơn vị theo cấp công ty, khối, phòng ban và nhóm. Danh mục chức danh được dùng khi
        phân công nhân sự. Ngừng hoạt động để giữ lại lịch sử thay vì xóa danh mục.
      </HelpPopover>
      {editable && (
        <button
          type="button"
          className="button primary"
          disabled={!resource.data || Boolean(resource.error)}
          onClick={create}
        >
          <Plus size={18} aria-hidden="true" />
          Thêm {tab === 'units' ? 'đơn vị' : 'chức danh'}
        </button>
      )}
    </>
  );
  return (
    <section className="directory-page workspace-list" aria-label="Cơ cấu tổ chức">
      <h1 className="sr-only">Cơ cấu tổ chức</h1>
      {!isWorkplaceTab && <ErrorBox message={resource.error || action.error} />}
      <div className="org-switches"><div className="directory-tabs" role="group" aria-label="Danh mục tổ chức">
        <button
          type="button"
          aria-pressed={tab === 'units'}
          onClick={() => {
            setDiagram(false); setTab('units');
            setType('');
            setPage(1);
          }}
        >
          <Buildings size={18} aria-hidden="true" />
          Đơn vị tổ chức
          {resource.data && (
            <span className="directory-tab-count">{resource.data.units.length}</span>
          )}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'positions'}
          onClick={() => {
            setDiagram(false); setTab('positions');
            setType('');
            setPage(1);
          }}
        >
          <Users size={18} aria-hidden="true" />
          Chức danh
          {resource.data && (
            <span className="directory-tab-count">{resource.data.positions.length}</span>
          )}
        </button>
        {canManageWorkplace && (
          <>
            <button
              type="button"
              aria-pressed={tab === 'schedule'}
              onClick={() => {
                setDiagram(false);
                setTab('schedule');
              }}
            >
              <Calendar size={18} aria-hidden="true" />
              Lịch làm việc
            </button>
            <button
              type="button"
              aria-pressed={tab === 'storage'}
              onClick={() => {
                setDiagram(false);
                setTab('storage');
              }}
            >
              <Database size={18} aria-hidden="true" />
              Lưu trữ tệp
            </button>
          </>
        )}
      </div>
      {tab==='units' && <div className="directory-tabs" role="group" aria-label="Kiểu hiển thị đơn vị">
        <button type="button" aria-pressed={!diagram&&!hierarchical} onClick={()=>{setDiagram(false);setTree(false);setPage(1)}}>Danh sách</button>
        <button type="button" aria-pressed={!diagram&&hierarchical} onClick={()=>{setDiagram(false);clearFilters();setTree(true);setPage(1)}}>Cây phân cấp</button>
        <button type="button" aria-pressed={diagram} onClick={()=>{setDiagram(true);clearFilters()}}>Sơ đồ tổ chức</button>
      </div>}</div>
      {isWorkplaceTab ? <Workplace section={tab} /> : (
      diagram&&resource.data?<OrgChart roots={resource.data.chart} add={editable?u=>setEditing({name:'',kind:'units',type:u.type==='COMPANY'?'DIVISION':u.type==='DIVISION'?'DEPARTMENT':'TEAM',parentId:u.id,status:'ACTIVE'}):undefined}/>:<>
      <div className="directory-toolbar" role="group" aria-label="Tìm và lọc danh mục tổ chức">
        <Search
          size="large"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder={
            tab === 'units' ? 'Tìm theo tên hoặc mã đơn vị…' : 'Tìm theo tên hoặc mã chức danh…'
          }
        />
        <FilterSelect
          size="large"
          label="Phân loại danh mục"
          value={type}
          onChange={(event) => {
            setType(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả phân loại</option>
          {Object.entries(tab === 'units' ? unitTypes : positionTypes).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect
          size="large"
          label="Trạng thái danh mục"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Đang hoạt động</option>
          <option value="INACTIVE">Ngừng hoạt động</option>
        </FilterSelect>
        {hasFilters && (
          <button type="button" className="button" onClick={clearFilters}>
            Xóa bộ lọc
          </button>
        )}
        <span className="directory-count" role="status">
          {!resource.loading &&
            !resource.error &&
            `${rows.length} ${tab === 'units' ? 'đơn vị' : 'chức danh'}`}
        </span>
        <div className="toolbar-actions">{pageActions}</div>
      </div>
      <div className="panel directory-results" aria-busy={resource.loading}>
        {resource.loading ? (
          <Loading />
        ) : resource.error ? (
          <div className="directory-retry">
            <button type="button" className="button" onClick={resource.reload}>
              Thử lại
            </button>
          </div>
        ) : !rows.length ? (
          <Empty
            title={
              hasFilters
                ? 'Không tìm thấy kết quả'
                : tab === 'units'
                  ? 'Chưa có đơn vị tổ chức'
                  : 'Chưa có chức danh'
            }
            description={
              hasFilters
                ? 'Thử từ khóa khác hoặc xóa bộ lọc để xem lại danh sách.'
                : 'Thêm danh mục để thiết lập cơ cấu và phân công nhân sự.'
            }
            action={
              hasFilters ? (
                <button type="button" className="button" onClick={clearFilters}>
                  Xóa bộ lọc
                </button>
              ) : editable ? (
                <button type="button" className="button primary" onClick={create}>
                  Thêm {tab === 'units' ? 'đơn vị' : 'chức danh'}
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <DirectoryTableScroll label="Bảng cơ cấu tổ chức" stickyActions={editable}>
              <table>
                <thead>
                  <tr>
                    <th>{tab === 'units' ? 'Đơn vị' : 'Chức danh'}</th>
                    <th>Phân loại</th>
                    {tab==='units' && <th>Đơn vị cấp trên</th>}
                    <th>Trạng thái</th>
                    {editable && <th><span className="sr-only">Thao tác</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((r: any) => (
                    <tr key={r.id}>
                      <td>
                        <div className="person-cell" style={hierarchical && r.parent_id ? {paddingInlineStart:Math.min(6,parentPath(r.parent_id).split(' › ').length)*20}:undefined}>
                          {hierarchical && parents.has(r.id) && (
                            <button
                              type="button"
                              className="icon-button org-tree-toggle"
                              aria-expanded={!collapsed.has(r.id)}
                              aria-label={(collapsed.has(r.id) ? 'Mở rộng ' : 'Thu gọn ') + r.name}
                              onClick={() =>
                                setCollapsed((previous) => {
                                  const next = new Set(previous);
                                  if (next.has(r.id)) next.delete(r.id);
                                  else next.add(r.id);
                                  return next;
                                })
                              }
                            >
                              {collapsed.has(r.id) ? (
                                <ChevronRight size={18} aria-hidden="true" />
                              ) : (
                                <ChevronDown size={18} aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {hierarchical && r.parent_id && (
                            <span className="org-tree-branch" aria-hidden="true">
                              <CornerDownRight size={16} />
                            </span>
                          )}
                          <span className="table-icon">
                            {tab === 'units' ? <Buildings size={22} /> : <Users size={22} />}
                          </span>
                          <div>
                            <b>{r.name}</b>
                            {tab === 'units' ? <span className="subtext mono">{r.code}</span> : (
                              <span className="subtext">{unitsById.get(r.organizationalUnitId)?.name ??
                                (r.type === 'EXECUTIVE' ? 'Cấp công ty' : 'Dùng chung')}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="directory-type">
                          {(tab === 'units' ? unitTypes : positionTypes)[r.type]}
                        </span>
                      </td>
                      {tab==='units' && <td>{parentPath(r.parent_id) || 'Cấp cao nhất'}</td>}
                      <td>
                        <Badge status={r.status} />
                      </td>
                      {editable && (
                        <td>
                          <button
                            className="button"
                            type="button"
                            title={'Chỉnh sửa ' + r.name}
                            aria-label={'Sửa ' + r.name}
                            onClick={() => {
                              action.setError('');
                              setEditing({
                                ...r,
                                originalStatus: r.status,
                                kind: tab,
                                parentId: r.parent_id || '',
                                rankLevel: r.rank_level,
                              });
                            }}
                          >
                            <PencilSimple size={16} /> Sửa
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </DirectoryTableScroll>
            <Pagination page={activePage} total={rows.length} pageSize={10} onChange={setPage} />
          </>
        )}
      </div>
      </>)}
      {editing && (
        <Modal
          title={
            (editing.id ? 'Chỉnh sửa ' : 'Thêm ') +
            (editing.kind === 'units' ? 'đơn vị' : 'chức danh')
          }
          onClose={() => setEditing(null)}
        >
          <form
            className="directory-dialog-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await action.run(async () => {
                  await saveOrganizationEntry(editing);
                  resource.reload();
                }, 'Đã lưu danh mục tổ chức.')
              )
                setEditing(null);
            }}
          >
            <label className="field-label">
              Tên {editing.kind === 'units' ? 'đơn vị' : 'chức danh'} *
              <input
                required
                maxLength={150}
                value={editing.name}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <div className="form-fields">
              <label className="field-label">
                Phân loại
                <select
                  value={editing.type}
                  onChange={(e) => {
                    const next = e.target.value;
                    const parentTypes = (
                      {
                        COMPANY: [],
                        DIVISION: ['COMPANY'],
                        DEPARTMENT: ['COMPANY', 'DIVISION'],
                        TEAM: ['DEPARTMENT'],
                      } as Record<string, string[]>
                    )[next];
                    setEditing({
                      ...editing,
                      type: next,
                      organizationalUnitId: editing.kind === 'positions' && next === 'EXECUTIVE' &&
                        !resource.data?.units.some((u: any) => u.id === editing.organizationalUnitId && u.type === 'COMPANY')
                        ? '' : editing.organizationalUnitId,
                      parentId:
                        editing.kind === 'units'
                          ? resource.data?.units.find(
                              (u: any) => u.id === editing.parentId && parentTypes.includes(u.type),
                            )?.id ||
                            resource.data?.units.find((u: any) => parentTypes.includes(u.type))
                              ?.id ||
                            ''
                          : editing.parentId,
                    });
                  }}
                >
                  {Object.entries(editing.kind === 'units' ? unitTypes : positionTypes).map(
                    ([v, l]) => (
                      <option value={v} key={v}>
                        {l}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
            {editing.kind === 'units' ? (
              <label className="field-label">
                Đơn vị cấp trên
                <select
                  value={editing.parentId}
                  onChange={(e) => setEditing({ ...editing, parentId: e.target.value })}
                  required={editing.type !== 'COMPANY'}
                  disabled={editing.type === 'COMPANY'}
                >
                  <option value="">
                    {editing.type === 'COMPANY' ? 'Cấp cao nhất' : 'Chọn đơn vị cấp trên'}
                  </option>
                  {resource.data?.units
                    .filter(
                      (u: any) =>
                        u.id !== editing.id &&
                        u.status === 'ACTIVE' &&
                        (
                          {
                            COMPANY: [],
                            DIVISION: ['COMPANY'],
                            DEPARTMENT: ['COMPANY', 'DIVISION'],
                            TEAM: ['DEPARTMENT'],
                          } as Record<string, string[]>
                        )[editing.type]?.includes(u.type),
                    )
                    .map((u: any) => (
                      <option value={u.id} key={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
            ) : (
              <label className="field-label">
                Đơn vị áp dụng
                <select value={editing.organizationalUnitId ?? ''}
                  onChange={(event) => setEditing({ ...editing, organizationalUnitId: event.target.value })}>
                  <option value="">{editing.type === 'EXECUTIVE' ? 'Chỉ cấp công ty' : 'Dùng chung cho tất cả đơn vị'}</option>
                  {resource.data?.units.filter((unit: any) =>
                    (unit.status === 'ACTIVE' || unit.id === editing.organizationalUnitId) &&
                    (editing.type !== 'EXECUTIVE' || unit.type === 'COMPANY')
                  ).map((unit: any) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
                </select>
              </label>
            )}
            <label className="field-label">
              Trạng thái
              <select
                value={editing.status}
                onChange={(e) => setEditing({ ...editing, status: e.target.value })}
              >
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="INACTIVE">Ngừng hoạt động</option>
              </select>
            </label>
            <ErrorBox message={action.error} />
            <div className="modal-actions">
              <button type="button" className="button" disabled={action.busy} onClick={() => setEditing(null)}>
                Hủy
              </button>
              <button className="button primary" disabled={action.busy}>
                {action.busy
                  ? 'Đang lưu…'
                  : editing.id
                    ? 'Lưu thay đổi'
                    : editing.kind === 'units'
                      ? 'Thêm đơn vị'
                      : 'Thêm chức danh'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
