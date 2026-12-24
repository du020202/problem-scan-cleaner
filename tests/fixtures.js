/* 합성 시험지 사진 만들기: node tests/fixtures.js <폴더> */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const root = path.join(__dirname, '..'), out = process.argv[2]; fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch(), pg = await b.newPage(); await pg.setContent('<body></body>');
  await pg.evaluate(async f => { const x = new FontFace('TestFont', `url(data:font/woff2;base64,${f})`, { weight: '100 900' }); await x.load(); document.fonts.add(x); }, fs.readFileSync(root + '/src/font/PretendardVariable.woff2').toString('base64'));
  await pg.addScriptTag({ path: root + '/src/engine.js' }); await pg.addScriptTag({ path: __dirname + '/sheet.js' });
  for (const s of [1, 2, 3]) fs.writeFileSync(`${out}/p${s}.jpg`, Buffer.from((await pg.evaluate(s => makeSheet(s).photo.toDataURL('image/jpeg', .85), s)).split(',')[1], 'base64'));
  fs.writeFileSync(out + '/side.jpg', Buffer.from((await pg.evaluate(() => { const s = makeSheet(2).photo, c = document.createElement('canvas'); c.width = s.height; c.height = s.width; const x = c.getContext('2d'); x.translate(0, c.height); x.rotate(-Math.PI / 2); x.drawImage(s, 0, 0); return c.toDataURL('image/jpeg', .85); })).split(',')[1], 'base64'));
  fs.writeFileSync(out + '/bad.heic', 'not an image'); await b.close();
})();
