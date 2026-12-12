import {test} from 'node:test'
import assert from 'node:assert/strict'
import {codeForTool,normalizeExecute} from '../server/mcp/client.ts'
import {parsePlan} from '../server/llm/openrouter.ts'
import {buildChart,createPipeline} from '../server/pipeline/pipeline.ts'
import {prepareChart,animationDuration} from '../shared/chart-renderer.ts'
import {packBubbles} from '../shared/bubble-layout.ts'
import {pipelineDeps,createFakeMcp} from './support/fakes.ts'
const wrap=(result:any)=>({content:[{type:'text',text:JSON.stringify({result})}]})
const assets=[{id:'jupiter',name:'Jupiter Project',symbol:'JUP',market_cap_rank:5022},{id:'jupiter-exchange-solana',name:'Jupiter',symbol:'JUP',market_cap_rank:82},{id:'dogwifhat-base',name:'DogWifHat',symbol:'WIF',market_cap_rank:2700},{id:'dogwifcoin',name:'dogwifhat',symbol:'WIF',market_cap_rank:120}]
const resolve=(query:string,rows=assets)=>normalizeExecute('resolve_coin',wrap({coins:rows}),{query})
test('JUP and WIF resolve the intended prominent exact matches, not an old internal ID',()=>{
  assert.equal(resolve('Jupiter').coinId,'jupiter-exchange-solana')
  assert.equal(resolve('JUP').coinId,'jupiter-exchange-solana')
  assert.equal(resolve('Jupiter Project').coinId,'jupiter')
  assert.equal(resolve('Dogwifhat').coinId,'dogwifcoin')
  assert.equal(resolve('WIF').coinId,'dogwifcoin')
  assert.equal(resolve('WIF',assets.map(a=>({...a,market_cap_rank:null as any}))).reason,'ambiguous')
  assert.equal(resolve('unknown').reason,'not_found')
})
test('explicit platform filters search hits using the upstream platform and coin metadata',async()=>{
  const run=new Function('return '+codeForTool('resolve_coin',{query:'WIF',platform:'Base'}))()
  const client={search:{get:async()=>({coins:assets})},assetPlatforms:{get:async()=>[{id:'base',name:'Base',native_coin_id:'ethereum'}]},coins:{getID:async(id:string)=>({id,platforms:id==='dogwifhat-base'?{base:'0x123'}:{solana:'other'}})}}
  const raw=await run(client)
  assert.equal(normalizeExecute('resolve_coin',wrap(raw),{query:'WIF',platform:'Base'}).coinId,'dogwifhat-base')
  assert.equal(normalizeExecute('resolve_coin',wrap({coins:assets}),{query:'WIF',platform:'Base'}).coinId,null)
})
test('categories resolve against canonical catalogue without broadening combined scope',()=>{
  const rows=[{category_id:'solana-ecosystem',name:'Solana Ecosystem'},{category_id:'meme-token',name:'Meme'},{category_id:'solana-meme-coins',name:'Solana Meme'},{category_id:'base-ecosystem',name:'Base Ecosystem'}]
  const resolveCategory=(query:string, categories=rows)=>normalizeExecute('resolve_category',wrap({categories}),{query})
  assert.equal(resolveCategory('Solana').category,'solana-ecosystem')
  assert.equal(resolveCategory('Memecoin').category,'meme-token')
  assert.equal(resolveCategory('Memecoins').category,'meme-token')
  assert.equal(resolveCategory('Solana memecoins').category,'solana-meme-coins')
  assert.equal(resolveCategory('Solana memecoins',rows.filter(r=>r.category_id!=='solana-meme-coins')).category,null)
  assert.equal(resolveCategory('Unlisted').category,null)
})
test('relative returns, winner and raw USD tooltips derive from the same aligned observations',()=>{
  const times=[Date.UTC(2026,0,1),Date.UTC(2026,0,2),Date.UTC(2026,0,3)]
  const raw={seriesList:[{id:'eth',name:'Ethereum',label:'ETH',timestamps:times,values:[3000,3100,3060]},{id:'sol',name:'Solana',label:'SOL',timestamps:times,values:[60,61,66]}]}
  const p={coins:['eth','sol'],metric:'coin_price',days:3,granularity:'1d',comparisonMode:'relative'}
  const chart=buildChart('line',p,raw,undefined)
  assert.equal(chart.unit,'pct');assert.equal(chart.winner,'SOL wins');assert.ok(Math.abs(chart.winnerMargin-8)<1e-8);assert.deepEqual(chart.series[1].rawValues,[60,61,66]);assert.equal(chart.series[0].values[0],0)
  const scene=prepareChart(chart),svg=scene.renderFrame()
  assert.match(svg,/SOL wins/);assert.match(svg,/8.00 pp ahead/);assert.match(svg,/\$66.00/);assert.match(svg,/#2563eb/);assert.match(svg,/#c2410c/)
  assert.match(scene.hitTest(scene.layout.right,(scene.layout.top+scene.layout.bottom)/2)?.lines[1].value??'',/\+10.0% · \$66.00/)
  const abs=buildChart('line',{...p,comparisonMode:'absolute'},raw,undefined)
  assert.equal(abs.unit,'usd');assert.equal(abs.winner,undefined);assert.deepEqual(abs.series[1].values,[60,61,66])
  assert.throws(()=>buildChart('line',p,{seriesList:[{...raw.seriesList[0],values:[0,1,2]},raw.seriesList[1]]},undefined),/positive starting values/)
})
test('comparison planner supports relative defaults, explicit USD and canonical IDs',()=>{
  const base={coinQueries:['Ethereum','Solana'],days:7,metric:'coin_price'}
  assert.equal(parsePlan(JSON.stringify(base),'plan_comparison').params.comparisonMode,'relative')
  assert.equal(parsePlan(JSON.stringify({...base,comparisonMode:'absolute'}),'plan_comparison').params.comparisonMode,'absolute')
  assert.equal(parsePlan(JSON.stringify({...base,metric:'coin_market_cap'}),'plan_comparison').params.comparisonMode,'absolute')
  assert.equal(parsePlan(JSON.stringify({coinId:'jupiter',metric:'coin_price',days:7}),'plan_history').params.coinId,'jupiter')
  assert.deepEqual(parsePlan(JSON.stringify({coins:['jupiter','solana'],metric:'market_cap',days:30}),'plan_bar_race').params.coins,['jupiter','solana'])
  assert.throws(()=>parsePlan(JSON.stringify({...base,coinPlatforms:{WIF:'Base'}}),'plan_comparison'),/Coin platforms/)
})
test('light bubble gradients and animation share renderer, preserve size order and remain nonoverlapping',()=>{
  const bubbles=Array.from({length:10},(_,i)=>({label:`C${i}`,r:10**(i/3),x:i%2?4:-3,y:0,image:'https://coin-images.coingecko.com/coins/images/1/large/coin.png'}))
  const chart={kind:'bubble',window:'7d',bubbles},scene=prepareChart(chart)
  const svg=scene.renderFrame({progress:1,motion:1}),other=scene.renderFrame({progress:1,motion:1.3})
  assert.match(svg,/fill="#ffffff"/);assert.match(svg,/<radialGradient/);assert.match(svg,/#35b968/);assert.match(svg,/#df6473/);assert.match(svg,/<image/);assert.notEqual(svg,other);assert.equal(animationDuration(chart),4000)
  assert.match(scene.renderFrame({surface:'footer'}),/Powered by/)
  const {left,right,top,bottom}=scene.layout,packed=packBubbles(bubbles.map(b=>b.r),right-left,bottom-top)
  assert.ok(packed[9].r>packed[0].r)
  for(const a of packed)for(const b of packed)if(a.i!==b.i)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=a.r+b.r)
  for(const a of packed)assert.equal(scene.hitTest(a.x+left,a.y+top,1,1)?.index,a.i)
})
test('model-supplied group limit ten has a concise caption',async()=>{
  const fake=createFakeMcp(),plan=parsePlan(JSON.stringify({category:'Solana',limit:10,window:'7d',metric:'market_cap'}),'plan_bubble')
  const {deps}=pipelineDeps({mcpClient:fake,llm:{plan:async()=>plan}})
  const result=await createPipeline({...deps,mcpClient:fake,llm:{plan:async()=>plan}}).run({prompt:'Solana bubbles',wallet:'test'})
  assert.equal(result.ok,true);assert.doesNotMatch(result.text,/default|maximum|minimum visible/);assert.match(result.text,/Top 10/)
})

test('holder metadata comes from the requested contract and never exposes an address as the title',async()=>{
  const p={metric:'holder_history',network:'solana',tokenAddress:'fixture-address',days:7}
  const run=new Function('return '+codeForTool('get_token_holders_chart',p))()
  const holders=[[Date.UTC(2026,0,1),100],[Date.UTC(2026,0,2),95]]
  const client={onchain:{networks:{tokens:{holdersChart:{get:async()=>({data:{attributes:{token_holders_list:holders}}})},getAddress:async()=>({data:{attributes:{address:p.tokenAddress,name:'Jupiter',symbol:'JUP',image_url:'https://coin-images.coingecko.com/coins/images/1/large/jup.png'}}})}}}}
  const raw=normalizeExecute('get_token_holders_chart',wrap(await run(client)),p)
  const chart=buildChart('line',p,raw,undefined)
  assert.match(chart.title,/Jupiter holder count/);assert.equal(chart.caption,'Jupiter holders fell 5% over 7 days.');assert.match(chart.image,/jup.png/)
  client.onchain.networks.tokens.getAddress=async()=>{throw Error('metadata unavailable')}
  const missing=buildChart('line',p,normalizeExecute('get_token_holders_chart',wrap(await run(client)),p),undefined)
  assert.match(missing.title,/Token holder count/);assert.doesNotMatch(missing.title,/fixture-address/)
})
test('category names and actual scan count make concise chart captions',()=>{
  const p={category:'solana-ecosystem',limit:10,window:'7d',metric:'market_cap',ranking:'absolute_change'}
  const bubbles=Array.from({length:10},(_,i)=>({label:`C${i}`,x:i-5,r:i+1}))
  const chart=buildChart('bubble',p,{categoryName:'Solana Ecosystem',bubbles,scope:{scanned:300}},undefined)
  assert.equal(chart.caption,'Top 10 Solana Ecosystem movers · 7d · 300 coins scanned.')
  assert.doesNotMatch(chart.title,/solana-ecosystem/);assert.doesNotMatch(chart.caption,/default|radius|UTC buckets/)
})
