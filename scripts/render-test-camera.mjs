import { createRequire } from 'node:module';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { writeFileSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
const web = createRequire(resolve('apps/web/package.json'));
const { createElement } = web('react');
const { renderToStaticMarkup } = web('react-dom/server');
const { QRCodeSVG } = web('qrcode.react');
const sharp = createRequire(web.resolve('next/package.json'))('sharp');
const credential = process.argv[2],
  path = process.argv[3];
if (!credential || !path?.startsWith('/tmp/tixflow-operations-camera'))
  throw new Error('Only isolated test camera files are supported.');
const svg = renderToStaticMarkup(
  createElement(QRCodeSVG, { value: credential, size: 400, marginSize: 4 }),
);
const { data, info } = await sharp(Buffer.from(svg))
  .resize(400, 400)
  .extend({ top: 40, bottom: 40, left: 120, right: 120, background: '#fff' })
  .removeAlpha()
  .greyscale()
  .raw()
  .toBuffer({ resolveWithObject: true });
if (info.width !== 640 || info.height !== 480 || info.channels !== 1)
  throw new Error('Unexpected test image shape.');
const luma = Buffer.from(data.map((value) => 16 + Math.round((value * 219) / 255)));
const chroma = Buffer.alloc((640 * 480) / 2, 128);
const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, chroma]);
writeFileSync(
  path + '.tmp',
  Buffer.concat([
    Buffer.from('YUV4MPEG2 W640 H480 F5:1 Ip A1:1 C420jpeg\n'),
    ...Array.from({ length: 10 }, () => frame),
  ]),
);
renameSync(path + '.tmp', path);
