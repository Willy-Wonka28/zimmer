import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createLlm,parsePlan} from '../server/llm/openrouter.ts'
import {createPipeline,buildChart} from '../server/pipeline/pipeline.ts'
import {codeForTool,normalizeExecute} from '../server/mcp/client.ts'
import {prepareChart} from '../shared/chart-renderer.ts'
import {redactDiagnostic} from '../server/logger.ts'
import {createFakeMcp,pipelineDeps} from './support/fakes.ts'

const wrap=(value:any)=>({content:[{type:'text',text:JSON.stringify({result:value})}]})
function plan(name:string,params:any){return parsePlan(JSON.stringify(params),name)}
function modelResponse(name:string,params:any){return new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{function:{name,arguments:JSON.stringify(params)}}]}}]}))}

for(const [prompt,queries,ids] of [
  ['ETH vs SOL, last 7 days',['Ethereum','Solana'],['ethereum','solana']],
  ['SOL vs jitoSOL, last 7 days',['Solana','Jito Staked SOL'],['solana','jito-staked-sol']],
] as const){
  test(`${prompt}: one planner call, all identities verified, multi-line output`,async()=>{
    const fake=createFakeMcp({resolve:{ethereum:'ethereum',solana:'solana','jito staked sol':'jito-staked-sol'}})
    let calls=0
    const llm=createLlm({apiKey:'fixture',model:'test',fetchImpl:(async()=>{calls++;return modelResponse('plan_comparison',{coinQueries:queries,metric:'coin_price',days:7,caption_template:'Any cosmetic caption is ignored.'})}) as any})
    const {deps}=pipelineDeps({mcpClient:fake,llm})
    const result=await createPipeline({...deps,mcpClient:fake,llm}).run({prompt,wallet:'test'})
    assert.equal(result.ok,true);assert.equal(calls,1)
    assert.equal(result.chart.kind,'line');assert.equal(result.chart.frames,undefined)
    assert.deepEqual(result.params.coins,ids);assert.equal(result.params.granularity,'4h')
    assert.equal(result.chart.series.length,2);assert.equal(result.chart.unit,'pct');assert.equal(result.chart.series[0].values[0],0);assert.equal(result.chart.winner,`${ids[0].toUpperCase()} wins`)
    assert.deepEqual(fake.calls.map(c=>c.tool),['resolve_coin','resolve_coin','get_coins_market_chart'])
    const scene=prepareChart(result.chart);const svg=scene.renderFrame();assert.match(svg,/2 assets/)
    assert.equal(scene.hitTest(scene.layout.left+10,(scene.layout.top+scene.layout.bottom)/2)?.lines.length,2)
  })
}

test('price ranking uses historical prices, with no caption or title contract',()=>{
  const result=plan('plan_bar_race',{coinQueries:['Bitcoin','Ethereum','Solana','Dogecoin'],metric:'price',days:30})
  assert.equal(result.chartType,'bar_race');assert.equal(result.params.metric,'price');assert.equal(result.params.granularity,'1d')
})
test('default race granularity and explicit granularity are deterministic',()=>{
  const p={coinQueries:['Solana','Jupiter','dogwifhat'],metric:'market_cap'}
  for(const [days,granularity] of [[1,'4h'],[7,'4h'],[30,'1d'],[90,'1d']] as const)assert.equal(plan('plan_bar_race',{...p,days}).params.granularity,granularity)
  assert.equal(plan('plan_bar_race',{...p,days:30,granularity:'12h'}).params.granularity,'12h')
  assert.throws(()=>plan('plan_bar_race',{...p,days:30,granularity:'5m'}),/granularity/)
})
test('unspecified group count defaults to ten without implementation jargon; named assets are preserved',async()=>{
  const p=plan('plan_bubble',{category:'Solana Ecosystem',metric:'market_cap',window:'7d',ranking:'absolute_change'})
  assert.equal(p.params.limit,10);assert.equal(p.defaultedLimit,true)
  assert.equal(plan('plan_bubble',{category:'Solana Ecosystem',limit:4,metric:'market_cap',window:'7d'}).defaultedLimit,false)
  assert.equal(plan('plan_bar_race',{coinQueries:['SOL','ETH'],metric:'price',days:7}).params.limit,undefined)
  const {deps}=pipelineDeps();deps.llm={plan:async()=>p}
  const r=await createPipeline(deps).run({prompt:'Which Solana tokens are moving the most this week?',wallet:'w'})
  assert.equal(r.ok,true);assert.equal(r.chart.bubbles.length,10);assert.match(r.text,/Top 10/);assert.doesNotMatch(r.text,/default limit/);assert.doesNotMatch(r.chart.caption,/default limit/)
})
test('alternative visualizations retain metric and period; no extra model round',()=>{
  const r=plan('plan_bar_race',{coinQueries:['Solana','Bitcoin'],metric:'price',days:30,alternative:'A horizontal bar race fits historical rankings.'})
  assert.equal(r.action,'generate_alternative');assert.equal(r.params.metric,'price');assert.equal(r.params.days,30);assert.match(r.message,/bar race/)
})
test('actual historical timestamps align within bounded tolerance, without inventing samples',()=>{
  const t=Date.UTC(2026,11,1),step=14400000
  const p={coins:['solana','jito-staked-sol'],days:1,metric:'price',granularity:'4h'}
  const s=(id:string,offset:number,values:number[])=>({id,label:id,values,timestamps:values.map((_,i)=>t+i*step+offset)})
  const raw={seriesList:[s('solana',-2000,[1,2,3]),s('jito-staked-sol',1000,[4,5,6])]}
  const c=buildChart('bar_race',p,raw,undefined);assert.deepEqual(c.timestamps,[t,t+step,t+2*step]);assert.deepEqual(c.series.map(x=>x.values),[[1,2,3],[4,5,6]])
  assert.throws(()=>buildChart('bar_race',p,{seriesList:[s('solana',0,[1,2]),s('jito-staked-sol',7200000,[4,5])]},undefined),/Not enough aligned/)
  assert.throws(()=>buildChart('bar_race',p,{seriesList:[s('solana',0,[1,2])]},undefined),/Insufficient matching/)
})
test('ecosystem movers use actual change magnitude and disclose bounded selection scope',async()=>{
  const p={category:'solana-ecosystem',metric:'market_cap',window:'7d',ranking:'absolute_change',limit:2}
  const run=new Function('return '+codeForTool('get_coin_bubbles',p))()
  const rows=[{id:'large',market_cap:10000,price_change_percentage_7d_in_currency:2},{id:'down',market_cap:10,price_change_percentage_7d_in_currency:-30},{id:'up',market_cap:20,price_change_percentage_7d_in_currency:20}]
  const response=await run({coins:{markets:{get:async()=>rows}}})
  assert.deepEqual(response.markets.map(x=>x.id),['down','up']);assert.equal(response.scope.scanned,3)
  const raw=normalizeExecute('get_coin_bubbles',wrap(response),p)
  assert.deepEqual(raw.bubbles.map(b=>b.x),[-30,20]);assert.match(buildChart('bubble',p,raw,undefined).caption,/3 coins scanned/)
})
test('asset lookup refuses ambiguous symbols and resolves exact name or ID',()=>{
  const rows=[{id:'jito-staked-sol',name:'Jito Staked SOL',symbol:'JITOSOL'},{id:'different',name:'Different token',symbol:'JITOSOL'}]
  assert.equal(normalizeExecute('resolve_coin',wrap({coins:rows}),{query:'Jito Staked SOL'}).coinId,'jito-staked-sol')
  assert.equal(normalizeExecute('resolve_coin',wrap({coins:rows}),{query:'JITOSOL'}).reason,'ambiguous')
  assert.equal(normalizeExecute('resolve_category',wrap({categories:[{category_id:'solana-ecosystem',name:'Solana Ecosystem'}]}),{query:'Solana Ecosystem'}).category,'solana-ecosystem')
})
test('missing asset error includes requested and returned identities',()=>{
  assert.throws(()=>normalizeExecute('get_coins_market_chart',wrap({series:[{id:'solana'}]}),{coins:['solana','dogwifcoin']}),/dogwifcoin; returned: solana/)
})
test('diagnostics redact secrets and retain structured tool arguments',()=>{
  const out:any=redactDiagnostic({authorization:'Bearer hidden',arguments:JSON.stringify({coinQueries:['Ethereum','Solana'],days:7}),detail:'bad sk-or-v1-example-secret'})
  assert.equal(out.authorization,'[redacted]');assert.equal(out.arguments.days,7);assert.doesNotMatch(out.detail,/example-secret/)
})
