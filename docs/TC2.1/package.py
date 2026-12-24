from pathlib import Path
import re,zipfile
p=Path('docs/TC2.1')
# Add ready-to-insert image links alongside editable sources.
for name in ['ORVA_SRS.md','ORVA_Chuong_3.md']:
 f=p/name;s=f.read_text(encoding='utf8');s=s.replace('## Mô hình nghiệp vụ','## 3. Mô hình nghiệp vụ') if name=='ORVA_SRS.md' else s
 s=s.replace('*Hình 3.1. Quy trình','![Hình 3.1 – As-is](diagrams/BP-01.png)\n\n*Hình 3.1. Quy trình').replace('*Hình 3.2. Quy trình','![Hình 3.2 – To-be](diagrams/BP-02.png)\n\n*Hình 3.2. Quy trình')
 s=s.replace('hủy theo trạng thái;','hủy ở DRAFT hoặc PENDING;')
 f.write_text(s,encoding='utf8')
f=p/'ORVA_SDD.md';s=f.read_text(encoding='utf8')
for id in ['D-01','D-02','D-03','D-04','D-05','D-06']:
 s=s.replace(f'*{id}.',f'![{id} (hình tóm tắt)](diagrams/{id}.png)\n\n*{id}.')
s=s.replace('ERD bổ sung tự sinh từ các quan hệ Prisma trong phụ lục.','ERD bổ sung từ các quan hệ Prisma trong diagrams/ERD_*.mmd. Các PNG tóm tắt, bản nguồn chứa nhánh và quan hệ đầy đủ.').replace('mỗi lần gửi lưu RequestSubmission','mỗi lần gửi lưu RequestSubmission')
s=s.replace('F-11: hiện có trang delegations nhưng chưa thấy controller/model backend ủy quyền task; cần đặc tả triển khai riêng.','F-11: hiện có trang delegations nhưng chưa thấy controller/model backend ủy quyền task; cần đặc tả triển khai riêng. CHECK của migration 20261206010000_record_approval_task_decisions đòi actor_assignment_id = assignee_assignment_id khi có actor; cần thiết kế lại quan hệ actor/assignee và ràng buộc cùng kiểm thử hồi quy trước khi hỗ trợ ủy quyền.')
f.write_text(s,encoding='utf8')
f=p/'ORVA_Tu_dien_du_lieu.md';s=f.read_text(encoding='utf8');s+='\n## Bổ sung ràng buộc từ migration SQL\n\n| Migration | Ràng buộc đáng chú ý |\n| --- | --- |\n| 20261203180000_activate_workflows | Unique index có điều kiện cho workflow ACTIVE theo biểu mẫu; kiểm tra đối tượng audit. |\n| 20261204090000_create_requests | CHECK dữ liệu form; workflow_id và submitted_at đồng thời null hoặc không null; DRAFT chưa gửi; decided_at chỉ với APPROVED/REJECTED; thứ tự thời điểm. |\n| 20261204233400_add_request_draft_version | draft_version > 0. |\n| 20261206000000_create_workflow_execution | Unique partial index ux_step_runs_one_open_per_request, chỉ một run RUNNING/BLOCKED mỗi request. |\n| 20261206010000_record_approval_task_decisions | CHECK actor_assignment_id null hoặc bằng assignee_assignment_id; decided_at không trước created_at. Cần thay đổi có kiểm soát nếu hiện thực ủy quyền thay mặt. |\n| 20261207110000_create_request_result_notifications | Unique index thông báo kết quả theo request/type/recipient; đọc các migration tiếp theo khi kiểm tra vòng gửi. |\n| 20261208090000_add_request_revision_rounds | Round >0 ở submission; kiểm tra round và trạng thái; unique request/round/step; comment yêu cầu bổ sung. |\n| 20261208110000_add_request_submission_attachments | CHECK kích thước/nội dung tệp và liên kết với hồ sơ; FK ghép cho snapshot. |\n\nMigration SQL là lịch sử thay đổi, không chỉ schema hiện tại. Kiểm tra các migration sau đối với constraint được sửa/xóa trước khi chốt SDD.\n'
f.write_text(s,encoding='utf8')
# verify references, coverage, source count and package.
srs=(p/'ORVA_SRS.md').read_text(encoding='utf8')
tc=(p/'ORVA_Test_case_truy_vet.md').read_text(encoding='utf8')
us=re.findall(r'^\| US-(\d+) \|',srs,re.M);brs=re.findall(r'^\| BR-(\d+) \|',srs,re.M);nfrs=re.findall(r'^\| NFR-(\d+) \|',srs,re.M)
assert len(us)==40 and len(set(us))==40 and len(brs)==25 and len(nfrs)==6
assert all('TC-US-'+x in tc for x in us) and all('TC-NFR-'+x in tc for x in nfrs)
assert all('F-%02d'%i in srs for i in range(1,15))
for f in p.glob('*.md'):
 for img in re.findall(r'!\[[^\]]+\]\(([^)]+)\)',f.read_text(encoding='utf8')):
  assert (p/img).is_file(),(f,img)
files=[x for x in p.rglob('*') if x.is_file() and x.suffix in ('.md','.mmd','.puml','.png') and x.name!='preview_contact.png']
zip_path=p/'23110259_23110291_ORVA_Ho_so_TC2_1_SRS_SDD.zip'
with zipfile.ZipFile(zip_path,'w',zipfile.ZIP_DEFLATED) as z:
 for f in files:z.write(f,f.relative_to(p))
with zipfile.ZipFile(zip_path) as z:assert z.testzip() is None
print('Validated:',len(us),'US',len(brs),'BR',len(nfrs),'NFR;',len(files),'package files;',zip_path.stat().st_size,'bytes')
