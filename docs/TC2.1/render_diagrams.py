from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import math,textwrap,re
out=Path('docs/TC2.1/diagrams')
fontpath=r'C:\Windows\Fonts\arial.ttf'; boldpath=r'C:\Windows\Fonts\arialbd.ttf'
def font(size,b=False):return ImageFont.truetype(boldpath if b else fontpath,size)
COL={'ink':'#192C43','blue':'#E3EFF8','white':'#FFFFFF','muted':'#53677C','line':'#43627D','green':'#E6F3EA','yellow':'#FFF0CF'}
class Canvas:
 def __init__(self,w,h,title,sub=''):
  self.im=Image.new('RGB',(w,h),'white');self.d=ImageDraw.Draw(self.im);self.nodes={};self.w=w;self.h=h
  self.d.text((48,30),title,font=font(32,True),fill=COL['ink'])
  if sub:self.d.text((48,75),sub,font=font(18),fill=COL['muted'])
  self.d.line((48,110,w-48,110),fill='#CDD9E3',width=2)
 def wrapped(self,text,maxw,f):
  lines=[]
  for par in text.split('\n'):
   words=par.split(); line=''
   for word in words:
    nxt=(line+' '+word).strip()
    if self.d.textlength(nxt,font=f)>maxw and line:lines.append(line);line=word
    else:line=nxt
   lines.append(line)
  return lines
 def box(self,key,x,y,w,h,label,kind='blue'):
  self.nodes[key]=(x,y,w,h)
  self.d.rounded_rectangle((x,y,x+w,y+h),radius=15,fill=COL[kind],outline=COL['line'],width=3)
  f=font(21,True);lines=self.wrapped(label,w-24,f); total=len(lines)*27
  if total>h-10:f=font(17,True);lines=self.wrapped(label,w-18,f);total=len(lines)*22;step=22
  else:step=27
  for i,t in enumerate(lines):self.d.text((x+w/2,y+(h-total)/2+i*step),t,anchor='mt',font=f,fill=COL['ink'])
 def pt(self,k,side):
  x,y,w,h=self.nodes[k];return {'T':(x+w/2,y),'B':(x+w/2,y+h),'L':(x,y+h/2),'R':(x+w,y+h/2)}[side]
 def edge(self,a,b,sa='B',sb='T',label='',via=None):
  p=self.pt(a,sa);q=self.pt(b,sb);points=[p]+(via or [])+[q]
  self.d.line(points,fill=COL['line'],width=3,joint='curve')
  x,y=q;vx,vy=x-points[-2][0],y-points[-2][1];l=math.hypot(vx,vy)
  if l:
   ux,uy=vx/l,vy/l; self.d.polygon([(x,y),(x-13*ux+6*uy,y-13*uy-6*ux),(x-13*ux-6*uy,y-13*uy+6*ux)],fill=COL['line'])
  if label:
   u,v=points[0],points[1];lx=(u[0]+v[0])/2;ly=(u[1]+v[1])/2
   f=font(16);tw=self.d.textlength(label,font=f);self.d.rectangle((lx-tw/2-5,ly-11,lx+tw/2+5,ly+11),fill='white');self.d.text((lx,ly),label,font=f,anchor='mm',fill=COL['muted'])
 def note(self,x,y,text):
  self.d.text((x,y),text,font=font(17),fill=COL['muted'])
 def save(self,name):self.im.save(out/(name+'.png'))
# process as-is
c=Canvas(1200,1250,'BP-01. Quy trình phê duyệt hiện tại (as-is)','Minh họa quy trình tổng quát; không đại diện cho một doanh nghiệp đã được khảo sát trực tiếp.')
for k,y,t in [('a',145,'Bắt đầu'),('b',250,'Nhân viên lập đề nghị Word, Excel hoặc giấy'),('c',365,'Gửi email hoặc tin nhắn'),('d',480,'Người duyệt đọc và kiểm tra'),('e',595,'Đủ thông tin?'),('g',710,'Đồng ý?'),('i',825,'Còn cấp duyệt?'),('l',940,'Thông báo kết quả, lưu hồ sơ phân tán'),('z',1060,'Kết thúc')]:c.box(k,420,y,360,74,t,'yellow' if k in ['e','g','i'] else 'blue')
c.box('f',835,595,320,74,'Trả lại / bổ sung','white');c.box('h',835,710,320,74,'Thông báo từ chối','white');c.box('j',45,800,300,100,'Chuyển tiếp, nhắc thủ công','white')
for a,b in [('a','b'),('b','c'),('c','d'),('d','e'),('e','g'),('g','i'),('i','l'),('l','z')]:c.edge(a,b,label={'e':'Có','g':'Có','i':'Không'}.get(a,''))
c.edge('e','f','R','L','Không');c.edge('f','b','R','R',via=[(1175,632),(1175,287)]);c.edge('g','h','R','L','Không');c.edge('h','z','B','R',via=[(995,1097)]);c.edge('i','j','L','R','Có');c.edge('j','d','T','L',via=[(195,517)]);c.save('BP-01')
# Proposed process: numbered connectors to make loops legible
c=Canvas(1500,1580,'BP-02. Quy trình phê duyệt đề xuất (to-be)','Xanh: hệ thống tự động; trắng: người thực hiện; vàng: điều kiện; xanh lá: kết thúc.')
main=[('a','Nhân viên chọn mẫu, nhập dữ liệu, gửi','white'),('b','Xác thực, kiểm tra dữ liệu, chốt phiên bản','blue'),('c','Lưu submission; mở bước 1 vô điều kiện','blue'),('d','Còn bước cần xét?','yellow'),('e','Điều kiện phù hợp?','yellow'),('f','Xác định người duyệt, tính SLA','blue'),('g','Đủ ứng viên hợp lệ?','yellow'),('h','Tạo nhiệm vụ; nhắc hạn, chuyển cấp theo lịch','blue'),('i','Người duyệt thực hiện quyết định','white'),('j','Tổng hợp quyết định ALL/ANY','blue'),('k','Kết quả bước?','yellow')]
for i,(key,t,kind) in enumerate(main):c.box(key,520,145+i*115,440,78,t,kind)
for a,b in zip(main,main[1:]):c.edge(a[0],b[0],label={'d':'Có','e':'Có','g':'Có','i':'Duyệt / từ chối'}.get(a[0],''))
c.box('invalid',1040,260,410,78,'Không hợp lệ: trả lỗi, sửa hồ sơ','white')
c.edge('b','invalid','R','L','Lỗi')
c.box('done',1040,490,410,78,'APPROVED: thông báo, kết thúc','green');c.edge('d','done','R','L','Không')
c.box('skip',45,605,390,78,'SKIPPED; xét bước tiếp theo','blue');c.edge('e','skip','L','R','Không');c.edge('skip','d','T','L',via=[(240,529)])
c.box('blocked',1040,835,410,78,'BLOCKED: lưu lý do và chờ xử lý','yellow');c.edge('g','blocked','R','L','Không')
c.box('rev',45,1065,390,78,'NEEDS_REVISION; đóng task chờ','blue');c.edge('i','rev','L','R','Bổ sung');c.box('resub',45,1180,390,85,'Nhân viên bổ sung và gửi lại','white');c.edge('rev','resub');c.box('round',45,1310,390,85,'Tăng round, giữ phiên bản; trở về bước 1','blue');c.edge('resub','round')
c.box('rej',1040,1295,410,78,'REJECTED: đóng task, thông báo','green');c.edge('k','rej','R','L','Từ chối')
c.box('next',520,1440,440,78,'Qua: xét bước tiếp; chưa đủ: chờ quyết định','blue');c.edge('k','next');c.save('BP-02')
# context
c=Canvas(1260,760,'D-01. Sơ đồ ngữ cảnh ORVA','Các vai trò tương tác với một hệ thống web; SMTP chỉ phục vụ khôi phục tài khoản.')
for k,x,y,w,h,t in [('n',55,170,290,90,'Nhân viên'),('p',55,330,290,90,'Người phê duyệt'),('a',55,490,290,90,'Quản trị viên'),('s',870,170,330,90,'Lãnh đạo'),('m',870,490,330,90,'SMTP / Mailpit'),('o',465,310,340,135,'ORVA — cấu hình, vận hành, giám sát')]:c.box(k,x,y,w,h,t,'white' if k!='o' else 'blue')
c.edge('n','o','R','L',via=[(400,215),(400,355)]);c.edge('p','o','R','L');c.edge('a','o','R','L',via=[(400,535),(400,400)]);c.edge('s','o','L','R',via=[(830,215),(830,355)]);c.edge('o','m','R','L',via=[(830,400),(830,535)])
c.note(55,650,'Nhân viên: hồ sơ; người duyệt: nhiệm vụ; quản trị: tổ chức và cấu hình; lãnh đạo: KPI.');c.save('D-01')
# components
c=Canvas(1500,990,'D-02. Sơ đồ thành phần','Client–server, backend modular monolith; các thành phần dùng chung PostgreSQL.')
c.box('ui',550,145,400,75,'Trình duyệt / React');c.box('next',550,255,400,75,'Next.js App Router /api/[...path]');c.box('nest',550,365,400,75,'NestJS: controller, guard, DTO')
c.edge('ui','next');c.edge('next','nest')
mods=[('auth',60,'Auth / Authorization'),('org',345,'Users / Organization'),('form',630,'Forms / Workflows'),('req',915,'Requests / Attachments'),('not',1200,'Notifications / AuditLog')]
for key,x,t in mods:c.box(key,x,520,240,90,t)
for key,x,t in mods:c.edge('nest',key,'B','T',via=[(750,475),(x+120,475)])
c.box('engine',915,670,240,85,'WorkflowExecution / ApprovalInbox');c.edge('req','engine');c.box('sch',1200,670,240,85,'Scheduler 60 giây');c.edge('sch','engine','L','R')
c.box('db',500,820,500,80,'Prisma / DatabaseService / PostgreSQL','green')
for key in ['auth','org','form','engine','not']:
 a=c.pt(key,'B');q=c.pt('db','T');c.edge(key,'db','B','T',via=[(a[0],785),(q[0],785)])
c.save('D-02')
# ERD main, grouped as chains with concise cardinalities
c=Canvas(1580,1050,'D-03. ERD lõi định nghĩa và thực thi','Quan hệ 1–n (mũi tên về phía nhiều); chi tiết mọi trường và FK ghép có trong 3 ERD nguồn.')
for key,x,y,t in [('u',50,150,'User'),('ea',50,285,'EmployeeAssignment'),('r',590,285,'Request'),('fr',590,150,'FormTemplateRevision'),('ft',590,15+115,'')]:
 if not t:continue
 c.box(key,x,y,390,80,t)
c.box('ft',1090,150,400,80,'FormTemplate');c.box('wf',1090,285,400,80,'Workflow');c.box('ws',1090,420,400,80,'WorkflowStep');c.box('sub',590,420,390,80,'RequestSubmission');c.box('run',590,555,390,80,'WorkflowStepRun');c.box('task',590,690,390,80,'ApprovalTask');c.box('audit',590,825,390,80,'AuditLog (0..1/task)');c.box('att',50,420,390,80,'RequestAttachment');c.box('sa',50,555,390,80,'SubmissionAttachment');c.box('notice',1090,690,400,80,'Notification')
c.edge('u','ea');c.edge('ea','r','R','L');c.edge('ft','fr','L','R');c.edge('fr','r');c.edge('fr','wf','R','T',via=[(1050,190),(1050,255),(1290,255)]);c.edge('wf','r','L','R');c.edge('wf','ws');c.edge('r','sub');c.edge('sub','run');c.edge('ws','run','B','R',via=[(1290,595)]);c.edge('run','task');c.edge('task','audit');c.edge('r','att','L','R',via=[(515,325),(515,460)]);c.edge('att','sa');c.edge('sub','sa','L','R',via=[(515,460),(515,595)]);c.edge('task','notice','R','L');c.note(50,970,'Các FK ghép (revision, workflow, round) và ràng buộc UNIQUE bảo đảm tính toàn vẹn xuyên bảng.');c.save('D-03')
# sequence diagrams
def sequence(name,title,labels,messages):
 w=1600;h=180+len(messages)*72+50;c=Canvas(w,h,title,'Các mũi tên biểu diễn lời gọi và phản hồi theo thứ tự từ trên xuống.')
 xs=[110+i*(w-220)/(len(labels)-1) for i in range(len(labels))]
 for i,l in enumerate(labels):c.box(str(i),int(xs[i]-105),135,210,65,l);c.d.line((xs[i],200,xs[i],h-35),fill='#B5C5D2',width=2)
 for n,(a,b,t) in enumerate(messages):
  y=230+n*72;x1,x2=xs[a],xs[b];c.d.line((x1,y,x2,y),fill=COL['line'],width=3);sgn=1 if x2>x1 else -1;c.d.polygon([(x2,y),(x2-12*sgn,y-5),(x2-12*sgn,y+5)],fill=COL['line'])
  f=font(17);maxw=abs(x2-x1)-8;lines=c.wrapped(t,maxw,f)
  for i,s in enumerate(lines):c.d.text(((x1+x2)/2,y-8-(len(lines)-1-i)*18),s,font=f,anchor='ms',fill=COL['ink'])
 c.save(name)
sequence('D-04','D-04. Tuần tự gửi hồ sơ',['Nhân viên','Next.js /api','Requests Service','Requests Repository','WorkflowExecution','PostgreSQL'],[(0,1,'Gửi hồ sơ'),(1,2,'POST /requests/:id/submit'),(2,3,'Kiểm tra và gửi'),(3,5,'Giao dịch, kiểm tra và khóa dữ liệu'),(3,5,'Chốt phiên bản, lưu submission'),(3,4,'startFirstStep'),(4,5,'Resolve ứng viên đủ quyền'),(4,5,'RUNNING + task hoặc BLOCKED'),(3,5,'Commit'),(2,1,'Kết quả / tiến trình'),(1,0,'Hiển thị trạng thái')])
sequence('D-05','D-05. Tuần tự xử lý quyết định',['Người duyệt','Next.js /api','ApprovalInbox','Repository','WorkflowExecution','PostgreSQL'],[(0,1,'Ra quyết định'),(1,2,'POST task decision'),(2,3,'decide'),(3,5,'BEGIN, SELECT request FOR UPDATE'),(3,5,'Kiểm tra lại quyền, vòng và trạng thái'),(3,5,'UPDATE task WHERE PENDING'),(3,5,'INSERT audit unique'),(3,4,'Tổng hợp ALL/ANY hoặc bổ sung'),(4,5,'Cập nhật step / request / task'),(3,5,'COMMIT'),(2,1,'Kết quả'),(1,0,'Cập nhật hộp việc')])
c=Canvas(1300,665,'D-06. Sơ đồ triển khai local','Môi trường hiện tại; không khẳng định đã triển khai staging công khai.')
c.box('client',50,250,250,90,'Trình duyệt','white');c.box('fe',365,250,250,90,'Next.js');c.box('be',680,250,250,90,'NestJS');c.box('pg',1020,170,235,90,'PostgreSQL 17');c.box('mail',1020,350,235,90,'Mailpit SMTP');c.box('v',1020,500,235,75,'postgres_data','green')
c.edge('client','fe','R','L','HTTP');c.edge('fe','be','R','L','Proxy');c.edge('be','pg','R','L',via=[(970,295),(970,215)]);c.edge('be','mail','R','L',via=[(970,295),(970,395)]);c.edge('pg','v','R','R',via=[(1270,215),(1270,537)])
c.note(50,610,'DB: host 127.0.0.1:5434 mặc định → 5432; API upstream mặc định 127.0.0.1:3005.');c.save('D-06')
print('Rendered',len(list(out.glob('*.png'))),'PNG diagrams')
