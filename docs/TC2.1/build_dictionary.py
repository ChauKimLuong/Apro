from pathlib import Path
import re, zipfile
out=Path('docs/TC2.1')
files=sorted(Path('backend/prisma/models').glob('*.prisma'))
models={}; enums={}; descriptions={
'User':'Tài khoản đăng nhập','AuthSession':'Phiên đăng nhập phía máy chủ','PasswordResetCode':'Mã khôi phục mật khẩu','Permission':'Quyền thao tác nguyên tử','SystemRole':'Vai trò hệ thống','RoleAssignment':'Gán vai trò cho phân công','RolePermission':'Liên kết vai trò–quyền','FormPreset':'Mẫu trường/gợi ý thiết kế','FormPresetField':'Trường của preset','FormTemplate':'Định danh và trạng thái biểu mẫu','FormTemplateRevision':'Phiên bản định nghĩa biểu mẫu','FormTemplateWorkingDraft':'Bản làm việc của revision mới','FormField':'Định nghĩa trường theo revision','Notification':'Thông báo trong ứng dụng','OrganizationalUnit':'Đơn vị thuộc cây doanh nghiệp','Position':'Chức danh','EmployeeAssignment':'Phân công nhân sự và quan hệ quản lý','Request':'Hồ sơ yêu cầu và trạng thái hiện hành','RequestSubmission':'Bản lưu dữ liệu từng vòng gửi','RequestAttachment':'Tệp đính kèm và nội dung','SubmissionAttachment':'Liên kết bản chụp tệp theo vòng','WorkflowStepRun':'Lần thực thi một bước trong một vòng','ApprovalTask':'Nhiệm vụ và quyết định của một người duyệt','Workflow':'Phiên bản quy trình','WorkflowStep':'Cấu hình một bước tuần tự','AuditLog':'Sự kiện truy vết nghiệp vụ'}
mean={
'id':'Định danh bản ghi','fullName':'Họ tên người dùng','email':'Địa chỉ email định danh tài khoản','status':'Trạng thái vòng đời / hiệu lực theo enum','passwordHash':'Giá trị băm mật khẩu','temporaryPasswordExpiresAt':'Thời điểm hết hạn mật khẩu tạm','tokenHash':'Giá trị băm token phiên','userId':'Tài khoản liên quan','expiresAt':'Thời điểm hết hạn','codeHash':'Giá trị băm mã khôi phục','issuedAt':'Thời điểm phát mã','failedAttempts':'Số lần xác minh mã thất bại','consumedAt':'Thời điểm mã đã được sử dụng','code':'Mã định danh nghiệp vụ','name':'Tên hiển thị','description':'Mô tả','isActive':'Cờ hoạt động','employeeAssignmentId':'Phân công được cấp vai trò','systemRoleId':'Vai trò hệ thống được gán','scopeType':'Phạm vi quyền toàn cục hoặc đơn vị','validFrom':'Thời điểm bắt đầu hiệu lực','validUntil':'Thời điểm hết hiệu lực','revokedAt':'Thời điểm thu hồi','permissionId':'Quyền được liên kết','kind':'Loại preset','sortOrder':'Thứ tự hiển thị','presetCode':'Mã preset cha','key':'Khóa dữ liệu trong định nghĩa trường','label':'Nhãn hiển thị','type':'Loại theo enum','isRequired':'Bắt buộc nhập','options':'Tập lựa chọn cho trường SELECT','version':'Số phiên bản','createdByAssignmentId':'Phân công tạo mẫu','targetOrganizationalUnitId':'Đơn vị được áp dụng mẫu','reviewerAssignmentId':'Phân công thẩm định','reviewComment':'Nhận xét thẩm định','createdAt':'Thời điểm tạo','submittedAt':'Thời điểm gửi','reviewedAt':'Thời điểm thẩm định','deletedAt':'Thời điểm xóa mềm','formTemplateId':'Định danh biểu mẫu','leaveDaysConfig':'Cấu hình tính số ngày nghỉ (JSONB)','baseVersion':'Phiên bản cơ sở của working draft','authorAssignmentId':'Phân công tác giả bản làm việc','templateVersion':'Phiên bản biểu mẫu tham chiếu','requestId':'Hồ sơ liên quan','approvalTaskId':'Nhiệm vụ liên quan','recipientAssignmentId':'Phân công nhận thông báo','title':'Tiêu đề thông báo','message':'Nội dung thông báo','readAt':'Thời điểm đọc','parentId':'Đơn vị cha','organizationalUnitId':'Đơn vị của phân công','positionId':'Chức danh của phân công','managerAssignmentId':'Phân công quản lý trực tiếp','isPrimary':'Cờ phân công chính','startedAt':'Thời điểm bắt đầu phân công','endedAt':'Thời điểm kết thúc phân công','draftVersion':'Số phiên bản cập nhật bản nháp','currentRound':'Vòng gửi hiện tại (0 trước gửi)','workflowId':'Định danh phiên bản quy trình đã chọn','requesterAssignmentId':'Phân công người tạo hồ sơ','formData':'Dữ liệu hồ sơ/snapshot JSONB','decidedAt':'Thời điểm quyết định','round':'Số thứ tự vòng gửi','uploadedByAssignmentId':'Phân công tải tài liệu','fileName':'Tên tệp','mimeType':'Kiểu MIME','sizeBytes':'Kích thước tệp theo byte','content':'Nội dung nhị phân tệp','archivedAt':'Thời điểm lưu trữ mềm tệp','attachmentId':'Định danh tệp đính kèm','workflowStepId':'Bước định nghĩa được thực thi','conditionMatched':'Kết quả xét điều kiện, null khi vô điều kiện','blockedReason':'Lý do bước bị chặn','enteredAt':'Thời điểm mở bước','completedAt':'Thời điểm kết thúc bước','stepRunId':'Lần thực thi bước nguồn','assigneeAssignmentId':'Phân công nhận nhiệm vụ','assigneeUserId':'Tài khoản nhận nhiệm vụ, dùng chống trùng','dueAt':'Hạn xử lý liên tục','remindAt':'Mốc nhắc hạn','actorAssignmentId':'Phân công thực sự thực hiện hành động','decisionComment':'Nội dung nhận xét/quyết định','stepIndex':'Thứ tự bước trong workflow','mode':'Quy tắc tổng hợp ALL/ANY','approverRules':'Mảng cấu hình xác định người duyệt JSONB','conditionMode':'ALL (AND) hoặc ANY (OR)','conditions':'Điều kiện thực hiện bước JSONB, null nếu vô điều kiện','slaMinutes':'Thời hạn xử lý tính bằng phút liên tục','remindBeforeMinutes':'Số phút nhắc trước hạn','escalationAssignmentId':'Phân công nhận thông báo chuyển cấp','eventType':'Loại sự kiện audit','details':'Metadata bổ sung của sự kiện','occurredAt':'Thời điểm sự kiện xảy ra'}
for p in files:
 s=p.read_text(encoding='utf8')
 for typ,n,b in re.findall(r'(?ms)^\s*(model|enum)\s+(\w+)\s*\{(.*?)^\}',s):
  (models if typ=='model' else enums)[n]=(p.name,b)
def mapname(n,line):
 m=re.search(r'@map\("([^"]+)"\)',line)
 return m.group(1) if m else n
def esc(s):return s.replace('|','\\|').replace('\n',' ')
lines=['# PHỤ LỤC SRS – TỪ ĐIỂN DỮ LIỆU ORVA','',f'Baseline: 12/12/2026, HEAD 6bb86bf; trích trực tiếp backend/prisma/models ({len(models)} model, {len(enums)} enum, {len(files)} tệp). Mỗi bảng liệt kê trường scalar/enum lưu trữ vật lý, không tính thuộc tính Prisma relation ảo. Ký hiệu ? là nullable, [] là mảng. PK/UK/FK và index cấp model lấy từ schema; CHECK/trigger và quy tắc nghiệp vụ xem migrations và SRS/SDD.','']
for n,(src,b) in models.items():
 table=re.search(r'@@map\("([^"]+)"\)',b).group(1)
 lines += [f'## {n} ({table})','',f'{descriptions[n]}. Nguồn: `backend/prisma/models/{src}`.','', '| Thuộc tính Prisma | Cột DB | Kiểu vật lý / Prisma | Null | Mô tả nghiệp vụ và ràng buộc trường |','| --- | --- | --- | --- | --- |']
 rel=[]; scalar=[]
 for line in b.splitlines():
  line=line.strip()
  if not line or line.startswith('//') or line.startswith('@@'):continue
  m=re.match(r'(\w+)\s+(\w+)(\?|\[\])?\s*(.*)',line)
  if not m:continue
  field,typ,mod,attrs=m.groups()
  if typ in models:
   if 'fields:' in attrs:rel.append(line)
   continue
  scalar.append(field)
  native=re.search(r'@db\.(\w+(?:\([^)]*\))?)',attrs)
  dtype=native.group(1) if native else {'String':'text','Int':'integer','Boolean':'boolean','DateTime':'timestamp','Json':'jsonb','Bytes':'bytea'}.get(typ,typ)
  if mod=='[]':dtype+='[]'
  desc=mean.get(field,'Giá trị nghiệp vụ '+field)
  attrs= re.sub(r'@map\("[^"]+"\)|@db\.\w+(?:\([^)]*\))?','',attrs).strip()
  lines.append('| '+' | '.join(map(esc,[field,mapname(field,line),dtype+' / '+typ+(mod or ''),'Có' if mod=='?' else 'Không',desc+('; `'+attrs+'`' if attrs else '')]))+' |')
 lines+=['','**Quan hệ FK và ràng buộc cấp bảng:**','']
 for line in rel+[x.strip() for x in b.splitlines() if x.strip().startswith('@@') and not x.strip().startswith('@@map')]:
  lines.append('- `'+line+'`')
 if not rel and not any(x.strip().startswith('@@') and not x.strip().startswith('@@map') for x in b.splitlines()):lines.append('- Không có thêm ràng buộc cấp bảng ngoài trường đã liệt kê.')
 lines.append('')
lines+=['## Danh mục enum','']
for n,(src,b) in enums.items():
 vals=[x.strip() for x in b.splitlines() if x.strip() and not x.strip().startswith(('@','//'))]
 lines.append(f'- **{n}** ({src}): '+', '.join(vals)+'.')
lines+=['','## Ràng buộc xuyên bảng và kiểm chứng','', '- BR-08, BR-14: FK ghép của Request đến revision và workflow; dữ liệu vòng gửi gắn ID revision đã chốt.','- BR-16, BR-19: unique step run theo request, vòng, step; unique task theo stepRun/user; unique audit theo task.','- BR-17: FK ghép SubmissionAttachment bảo đảm tệp thuộc đúng Request và vòng gửi.','- BR-05: kiểm tra quyền, phạm vi, hiệu lực ở backend; schema không thể thay toàn bộ kiểm tra nghiệp vụ.','- BR-21: transaction và khóa request bảo đảm nhất quán; FK và unique là lớp bảo vệ bổ sung.','- BR-23: unique notification theo task/type/recipient; các sự kiện có taskId null không có cùng bảo đảm unique như giá trị khác null.','- F-11 chưa có bảng riêng ở baseline. Không đưa mô hình ủy quyền giả vào từ điển hiện trạng.']
(out/'ORVA_Tu_dien_du_lieu.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
# ERD đầy đủ, chia theo nhóm nguồn để dễ đọc. Quan hệ vật lý từ relation có fields.
groups={
'01_To_chuc_va_quyen':['User','AuthSession','PasswordResetCode','EmployeeAssignment','OrganizationalUnit','Position','RoleAssignment','SystemRole','RolePermission','Permission'],
'02_Dinh_nghia':['FormPreset','FormPresetField','FormTemplate','FormTemplateRevision','FormTemplateWorkingDraft','FormField','Workflow','WorkflowStep'],
'03_Thuc_thi':['Request','RequestSubmission','WorkflowStepRun','ApprovalTask','AuditLog','Notification','RequestAttachment','SubmissionAttachment','Workflow','WorkflowStep','FormTemplateRevision','EmployeeAssignment']}
def name(n):return re.sub(r'(?<!^)(?=[A-Z])','_',n).upper()
for label,inc in groups.items():
 g=['erDiagram']
 for n in inc:
  src,b=models[n];
  g.append('  '+name(n)+' {')
  for line in b.splitlines():
   m=re.match(r'\s*(\w+)\s+(\w+)(\?|\[\])?\s*(.*)',line)
   if not m:continue
   field,typ,mod,attrs=m.groups()
   if typ in models:continue
   native=re.search(r'@db\.(\w+)',attrs)
   k=' PK' if '@id' in attrs else (' UK' if '@unique' in attrs else '')
   g.append('    '+(native.group(1) if native else typ)+('Array' if mod=='[]' else '')+' '+field+k)
  g.append('  }')
 for n in inc:
  for line in models[n][1].splitlines():
   m=re.match(r'\s*(\w+)\s+(\w+)(\?)?\s+@relation\(.*?fields:\s*\[(.*?)\]',line)
   if not m:continue
   f,target,opt,fields=m.groups()
   if target not in inc:continue
   # FK nullable controls optional parent, use child uniqueness when explicit single FK PK/UK (otherwise many).
   uniq= False
   if ',' not in fields:
    hit=re.search(r'^\s*'+re.escape(fields.strip())+r'\s+.*?(@id\b|@unique\b)',models[n][1],re.M)
    uniq=bool(hit)
   g.append(f'  {name(target)} {"o|" if opt else "||"}--{"o|" if uniq else "o{"} {name(n)} : {f}')
 (out/'diagrams'/('ERD_'+label+'.mmd')).write_text('\n'.join(g)+'\n',encoding='utf8')
# Correct cancel state and mandatory first step in all documents / sources.
for p in list(out.glob('*.md'))+list((out/'diagrams').glob('*.mmd')):
 s=p.read_text(encoding='utf-8-sig')
 s=s.replace(' NEEDS_REVISION --> CANCELLED: hủy nếu được phép\n','').replace('Hồ sơ ở trạng thái được phép và đúng chủ sở hữu','Hồ sơ DRAFT hoặc PENDING, đúng chủ sở hữu').replace('hồ sơ đã kết thúc hoặc người khác','hồ sơ NEEDS_REVISION, đã kết thúc hoặc người khác').replace('hủy theo trạng thái;','hủy khi DRAFT hoặc PENDING;').replace('người được giao đủ quyền mới quyết định','người được giao đủ quyền mới quyết định')
 s=s.replace('tạo submission, tìm bước kế tiếp','tạo submission, mở bước đầu vô điều kiện')
 p.write_text(s,encoding='utf8')
print(len(models),len(enums),sum(len(p.read_bytes()) for p in out.rglob('*') if p.is_file()))
