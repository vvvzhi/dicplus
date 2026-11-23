import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync, crc32 } from '../src/anki/zip.js';

test('crc32 与已知值一致', () => {
  assert.equal(crc32(Buffer.from('hello')), 0x3610a686);
  assert.equal(crc32(Buffer.from('')), 0);
});

test('ZIP 往返：内容与文件名保留', () => {
  const files = [
    { name: 'a.txt', data: 'hello' },
    { name: '中文名.txt', data: '内测内容' },
    { name: 'bin', data: Buffer.from([0, 1, 2, 255]) },
  ];
  const zipped = zipSync(files, { now: new Date('2026-11-23T09:00:00Z') });
  assert.equal(zipped.readUInt32LE(0), 0x04034b50, '应以本地文件头开头');

  const out = unzipSync(zipped);
  assert.deepEqual([...out.keys()].sort(), ['a.txt', 'bin', '中文名.txt']);
  assert.equal(out.get('a.txt').toString('utf8'), 'hello');
  assert.equal(out.get('中文名.txt').toString('utf8'), '内测内容');
  assert.deepEqual([...out.get('bin')], [0, 1, 2, 255]);
});

test('ZIP：压缩肉眼可见（重复内容）', () => {
  const text = 'Lorem ipsum dolor sit amet. '.repeat(200);
  const zipped = zipSync([{ name: 'big.txt', data: text }]);
  assert.ok(zipped.length < text.length / 5, `压缩后 ${zipped.length} 应远小于 ${text.length}`);

  const out = unzipSync(zipped);
  assert.equal(out.get('big.txt').toString('utf8'), text);
});

test('ZIP：store 模式（compress:false）同样可读', () => {
  const zipped = zipSync([{ name: 'raw.txt', data: 'abc' }], { compress: false });
  const out = unzipSync(zipped);
  assert.equal(out.get('raw.txt').toString('utf8'), 'abc');
});

test('ZIP：不可压缩内容自动改用 store', () => {
  // 随机字节压缩后通常更大
  const random = Buffer.from(Array.from({ length: 256 }, (_, i) => (i * 137) % 256));
  const zipped = zipSync([{ name: 'r', data: random }]);
  const out = unzipSync(zipped);
  assert.deepEqual([...out.get('r')], [...random]);
});

test('unzip 非 ZIP 输入抛错', () => {
  assert.throws(() => unzipSync(Buffer.from('not a zip at all')), /不是合法的 ZIP/);
});
