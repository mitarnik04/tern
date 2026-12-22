// minimal Anthropic Messages + OpenAI chat API
require('http').createServer((q,s)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{let j={};try{j=JSON.parse(b)}catch{}
require('fs').appendFileSync(process.env.LOG||'/tmp/ag/mock.log',q.method+' '+q.url+' msgs='+(j.messages||[]).length+' '+JSON.stringify((j.messages||[]).map(m=>JSON.stringify(m.content).match(/PING\d+/g)||'')).slice(0,300)+'\n');
if(q.url.includes('count_tokens')){s.setHeader('content-type','application/json');return s.end('{"input_tokens":5}')}
if(q.url.includes('/chat/completions')){s.setHeader('content-type','text/event-stream');const c=(d,f)=>s.write('data: '+JSON.stringify({id:'c',object:'chat.completion.chunk',created:1,model:'m',choices:[{index:0,delta:d,finish_reason:f||null}]})+'\n\n');c({role:'assistant',content:'PONG'});c({},'stop');s.write('data: [DONE]\n\n');return s.end()}
if(!q.url.includes('/messages')){s.setHeader('content-type','application/json');s.statusCode=q.method==='HEAD'?200:404;return s.end('{}')}
const m={id:'msg_'+Date.now(),type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:5,output_tokens:1}};
if(!j.stream){s.setHeader('content-type','application/json');return s.end(JSON.stringify({...m,content:[{type:'text',text:'PONG'}],stop_reason:'end_turn'}))}
s.setHeader('content-type','text/event-stream');const e=(t,d)=>s.write(`event: ${t}\ndata: ${JSON.stringify({type:t,...d})}\n\n`);
e('message_start',{message:m});e('content_block_start',{index:0,content_block:{type:'text',text:''}});e('content_block_delta',{index:0,delta:{type:'text_delta',text:'PONG'}});e('content_block_stop',{index:0});e('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage:{output_tokens:2}});e('message_stop',{});s.end()})}).listen(8123,'127.0.0.1');
