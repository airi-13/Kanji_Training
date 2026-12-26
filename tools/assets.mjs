import {mkdir, readFile, writeFile, cp} from 'node:fs/promises';

const target = new URL('../dist/site/',import.meta.url);
await mkdir(target, {recursive:true});
await cp(new URL('../curriculum/',import.meta.url),new URL('curriculum/',target),{recursive:true});
for (const file of ['mastery.js','mastery-core.js','stroke-order.js','app.js','styles.css','icon.svg','lessons.js','practice.js','cloud.js','teacher.js','catalog.js']) {
  await cp(new URL('../'+file,import.meta.url),new URL(file,target));
}
for (const file of ['index.html','teacher.html']) {
  const html = await readFile(new URL('../'+file,import.meta.url),'utf8');
  await writeFile(new URL(file,target),html.replace('<html lang="ja">','<html lang="ja" data-worker="yes">'));
}
