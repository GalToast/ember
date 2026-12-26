import { readFileSync } from 'node:fs';
const png = readFileSync('playtest/card1-390-1x.jpg').toString('base64');
const r = await fetch('http://127.0.0.1:8080/v1/chat/completions', {
  method: 'POST', headers: {'content-type':'application/json'},
  body: JSON.stringify({ model:'qwen4-35b-a3b-maxq32', temperature:0.2,
    messages:[{ role:'user', content:[
      { type:'text', text:'You are grading a phone card UI screenshot of a 3D card game. Rate the card face 0-10 for craft and describe the top 2 visual strengths and top 2 flaws in under 90 words.' },
      { type:'image_url', image_url:{ url:`data:image/jpeg;base64,${png}` } }
    ]}]}),
});
const j = await r.json();
console.log('HTTP', r.status);
console.log((j.choices?.[0]?.message?.content ?? JSON.stringify(j)).slice(0, 900));
