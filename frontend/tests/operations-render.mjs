// Render the real desktop components against API fixtures without a browser.
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

await build({
 stdin:{contents:`
 export {Delegations} from './features/operations/components/delegations';
 export {WorkflowMetrics} from './features/operations/components/workflow-metrics';
 export {AiAdmin} from './features/operations/components/ai-admin';
 export {FormStats} from './features/operations/components/form-stats';
 export {Dashboard} from './features/dashboard/components/dashboard';
 export {Comments} from './features/requests/components/comments';
 export {SessionContext} from './features/auth/hooks/use-session';
 export {fixtures} from '@/lib/api/use-resource';
 `,resolveDir:process.cwd()},
 bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react-dom','next','react-icons'],
 outfile:'test-results/operations-render/index.cjs',
 loader:{'.css':'empty','.module.css':'local-css'},
 plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/^next\/navigation$/},()=>({path:'next-nav',namespace:'fixture'}));
 b.onLoad({filter:/^next-nav$/,namespace:'fixture'},()=>({contents:'export function useRouter(){return {push(){},replace(){},back(){}}} export function usePathname(){return "/ai-admin"}'}));
 b.onResolve({filter:/use-resource$/},()=>({path:'resource',namespace:'fixture'}));
 b.onLoad({filter:/^resource$/,namespace:'fixture'},()=>({contents:"export const fixtures={}; export function useResource(path){return {data:path ? fixtures[path.split('?')[0]] : null,loading:false,error:'',reload(){}}}"}));
 }}]
});
const {Delegations,WorkflowMetrics,AiAdmin,FormStats,Dashboard,Comments,SessionContext,fixtures}=createRequire(import.meta.url)('../test-results/operations-render/index.cjs');
const permissions={REQUEST_APPROVE:['ORGANIZATION'],TASK_DELEGATE:['ORGANIZATION'],METRICS_VIEW:['ORGANIZATION'],SLA_OPERATE:['ORGANIZATION']};
function render(Component,props={}){
 return renderToStaticMarkup(h(SessionContext.Provider,{value:{actor:{assignmentId:'a',permissions,unitId:'unit'}}},h(Component,props)));
}
fixtures['operations/delegations']=[{id:'d',delegate_name:'Bình',reason:'Công tác',starts_at:'2020-01-01',ends_at:'2099-01-01',transferred:2}];
fixtures['operations/directory']=[];
assert.match(render(Delegations),/Thu hồi/);
assert.match(render(Delegations),/2 nhiệm vụ đã chuyển/);
fixtures['operations/metrics']={summary:{requests:3,byStatus:{APPROVED:2,PENDING:1},avg_request_minutes:45,steps:5,active:1,breached:1,sla_completed:4,sla_on_time:3},pending:[],bottlenecks:[{step_id:'s',form_name:'Mua hàng',name:'Phòng kế toán',samples:5,waiting:1,returned:0,breached:1,avg_completed_minutes:90,p95_completed_minutes:120,longest_wait_minutes:10}]};
const html=render(WorkflowMetrics);
assert.match(html,/75%/);
assert.match(html,/Phòng kế toán/);
assert.match(html,/Chạy kiểm tra hạn/);
assert.match(html,/<h2>Tổng số hồ sơ<\/h2><strong>3<\/strong>/);
delete permissions.SLA_OPERATE;
assert.doesNotMatch(render(WorkflowMetrics),/Chạy kiểm tra hạn/);
fixtures.dashboard={mine:{APPROVED:1,REJECTED:0},pendingInbox:0,inbox:[],personalQueue:[],recent:[],byMonth:[],byWeek:[],averageHours:0.5,completedSamples:1,approvalRate:100,overdueInbox:0};
assert.match(render(Dashboard),/30 phút/);
fixtures.dashboard.completedSamples=0;
assert.doesNotMatch(render(Dashboard),/30 phút/);
fixtures.dashboard.pendingInbox = 1;
fixtures.dashboard.inbox = [{
  id: 'pending-task',
  form_name: 'Đề nghị mua sắm',
  requester_name: 'Hà',
  submitted_at: '2026-12-12',
}];
const approverDashboard = render(Dashboard);
assert.match(approverDashboard, /Dòng chảy yêu cầu[\s\S]*Hồ sơ chờ duyệt[\s\S]*Đề nghị mua sắm/);
fixtures['requests/r/comments']=[{id:'note',body:'Trao đổi <riêng>',author:{user:{fullName:'Hà'}},createdAt:'2026-12-12'}];
assert.match(render(Comments,{id:'r'}),/Trao đổi &lt;riêng&gt;/);
const todayVN = new Date(Date.now() + 7 * 3600000);
const yesterdayVN = new Date(+todayVN - 86_400_000);
const reportDay = date => date.toISOString().slice(0, 10);
const chartDate = date => reportDay(date).split('-').reverse().join('/');
fixtures['usage/ai']={revision:2,model:'gemini-2.5-flash',spent:12.5,settings:{enabled:true,strict:false,limit:5,minutes:1,daily:50,tokens:50000,formLimit:3,formDaily:20,formOutput:8192,fillLimit:5,fillDaily:50,fillOutput:2048,timeout:30,warning:80,inputPrice:0.15,outputPrice:0.6,budget:100,overrides:[]},feedback:[{feature:'form',action:'positive',_count:6}],groups:[{userId:'u1',feature:'form',day:reportDay(todayVN),status:'OK',calls:3,input:900,output:500,total:1400,cost:0.0004}],logs:[],roles:[],users:[{id:'u1',fullName:'Nguyễn Minh An',employeeCode:'261201A'}]};
fixtures['usage/ai'].configured=false;
const missingKey=render(AiAdmin);
assert.match(missingKey,/Thiếu khóa Gemini/);
assert.doesNotMatch(missingKey,/AI đang bật/);
fixtures['usage/ai'].configured=true;
const aiMarkup=render(AiAdmin);
assert.match(aiMarkup,/AI đang bật/);
assert.match(aiMarkup,/title="Tháng này: [^"]*Còn lại/);
assert.match(aiMarkup,/Nguyễn Minh An/);
assert.ok(aiMarkup.includes(`aria-label="${chartDate(todayVN)}: 3 lượt gọi"`));
assert.ok(aiMarkup.includes(`aria-label="${chartDate(yesterdayVN)}: 0 lượt gọi"`));
const monthVN = reportDay(todayVN).slice(0, 7);
fixtures['usage/forms']={units:[{id:'u',name:'Phòng Nhân sự'}],report:{people:4,rows:[{id:'f1',name:'ĐƠN XIN NGHỈ PHÉP',status:'ACTIVE',uses:10,people:4,rate:90,hours:3.5,last:'2026-12-16T10:00:00Z'}],trend:[{month:monthVN,uses:10}],versions:[{id:'f1',version:2,uses:10}]}};
const statsMarkup=render(FormStats);
assert.match(statsMarkup,/ĐƠN XIN NGHỈ PHÉP/);
assert.match(statsMarkup,/Xuất CSV/);
assert.match(statsMarkup,/Biểu mẫu phổ biến/);
assert.ok(statsMarkup.includes(`aria-label="Tháng ${monthVN.split('-').reverse().join('/')}: 10 lượt gửi"`));
assert.match(statsMarkup,/aria-pressed="true">30 ngày<\/button>/);
assert.match(statsMarkup,/Toàn bộ/);
console.log('Operations rendering passed: delegation, metrics, ai-admin, form-stats, dashboard and comments.');
