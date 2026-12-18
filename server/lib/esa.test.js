import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapEsaItem, unwrapEsaString } from './esa.js';

test('unwrapEsaString passes plain strings through trimmed', () => {
  assert.equal(unwrapEsaString('  Pillars of Creation '), 'Pillars of Creation');
  assert.equal(unwrapEsaString(undefined), '');
  assert.equal(unwrapEsaString(42), '');
});

test('unwrapEsaString decodes Python byte-string reprs', () => {
  assert.equal(unwrapEsaString("b'NASA, ESA'"), 'NASA, ESA');
  assert.equal(unwrapEsaString('b"Hubble\'s View"'), "Hubble's View");
  assert.equal(unwrapEsaString("b'It\\'s here'"), "It's here");
  assert.equal(unwrapEsaString("b'A \\xe2\\x80\\x94 B'"), 'A \u2014 B');
  assert.equal(unwrapEsaString("b'line\\nbreak\\tand tab'"), 'line break and tab');
  assert.equal(unwrapEsaString("b'back\\\\slash'"), 'back\\slash');
});

test('mapEsaItem builds a normalized image record', () => {
  const image = mapEsaItem({
    ID: 'heic0601a',
    Title: "b'Galaxy \\xe2\\x80\\x94 M101'",
    Credit: "b'NASA, ESA'",
    ReferenceURL: 'https://esahubble.org/images/heic0601a/',
    'Spatial.ReferenceDimension': ['3000.0', '2000.0'],
    'Subject.Name': ["b'Messier 101'"],
    formats_url: {
      large: 'https://cdn.example/large.jpg',
      banner1920: 'https://cdn.example/banner.jpg',
      thumb700x: 'https://cdn.example/thumb.jpg'
    }
  }, 'esa/hubble');

  assert.equal(image.id, 'heic0601a');
  assert.equal(image.title, 'Galaxy \u2014 M101');
  assert.equal(image.url, 'https://cdn.example/banner.jpg');
  assert.equal(image.thumbnail, 'https://cdn.example/thumb.jpg');
  assert.equal(image.width, 3000);
  assert.equal(image.height, 2000);
  assert.equal(image.attribution, 'NASA, ESA (CC BY 4.0)');
  assert.equal(image.source, 'esa/hubble');
  assert.equal(image._keywords, 'galaxy \u2014 m101 messier 101');
});

test('mapEsaItem skips items without a usable image URL', () => {
  assert.equal(mapEsaItem({ formats_url: {} }, 'esa/webb'), null);
  assert.equal(mapEsaItem(null, 'esa/webb'), null);
});
