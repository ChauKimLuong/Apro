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
 export {Dashboard} from './features/dashboard/components/dashboard';
 export {Comments} from './features/requests/components/comments';
 export {SessionContext} from './features/auth/hooks/use-session';
 export {fixtures} from '@/lib/api/use-resource';
 `,resolveDir:process.cwd()},
 bundle:true,platform:'node',format:'cjs',jsx:'automatic',external:['react','react-dom','next','react-icons'],
 outfile:'test-results/operations-render/index.cjs',
 loader:{'.css':'empty','.module.css':'local-css'},
 plugins:[{name:'fixture',setup(b){
 b.onResolve({filter:/use-resource$/},()=>({path:'resource',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const fixtures={}; export function useResource(path){return {data:path ? fixtures[path.split('?')[0]] : null,loading:false,error:'',reload(){}}}"}));
 }}]
});
const {Delegations,WorkflowMetrics,Dashboard,Comments,SessionContext,fixtures}=createRequire(import.meta.url)('../test-results/operations-render/index.cjs');
const permissions={REQUEST_APPROVE:['ORGANIZATION'],TASK_DELEGATE:['ORGANIZATION'],METRICS_VIEW:['ORGANIZATION'],SLA_OPERATE:['ORGANIZATION']};
function render(Component,props={}){
 return renderToStaticMarkup(h(SessionContext.Provider,{value:{actor:{assignmentId:'a',permissions,unitId:'unit'}}},h(Component,props)));
}
fixtures['operations/delegations']=[{id:'d',delegate_name:'Bình',reason:'Công tác',starts_at:'2020-01-01',ends_at:'2099-01-01',transferred:2}];
fixtures['operations/directory']=[];
assert.match(render(Delegations),/Thu hồi/);
assert.match(render(Delegations),/2 nhiệm vụ đã chuyển/);
fixtures['operations/metrics']={summary:{steps:5,active:1,breached:1,sla_completed:4,sla_on_time:3},pending:[],bottlenecks:[{step_id:'s',form_name:'Mua hàng',name:'Phòng kế toán',samples:5,waiting:1,returned:0,breached:1,avg_completed_minutes:90,p95_completed_minutes:120,longest_wait_minutes:10}]};
const html=render(WorkflowMetrics);
assert.match(html,/75%/);
assert.match(html,/Phòng kế toán/);
assert.match(html,/Chạy kiểm tra hạn/);
delete permissions.SLA_OPERATE;
assert.doesNotMatch(render(WorkflowMetrics),/Chạy kiểm tra hạn/);
fixtures.dashboard={mine:{APPROVED:1,REJECTED:0},pendingInbox:0,inbox:[],personalQueue:[],recent:[],byMonth:[],byWeek:[],averageHours:0.5,completedSamples:1,approvalRate:100,overdueInbox:0};
assert.match(render(Dashboard),/30 phút/);
fixtures.dashboard.completedSamples=0;
assert.doesNotMatch(render(Dashboard),/30 phút/);
fixtures['requests/r/comments']=[{id:'note',body:'Trao đổi <riêng>',author:{user:{fullName:'Hà'}},createdAt:'2026-12-12'}];
assert.match(render(Comments,{id:'r'}),/Trao đổi &lt;riêng&gt;/);
console.log('Operations rendering passed: delegation, metrics, dashboard and comments.');
