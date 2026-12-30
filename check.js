const assert = require('node:assert/strict');
const code = require('node:fs').readFileSync(`${__dirname}/steam-tf2.user.js`, 'utf8');
const { price, proceeds } = require('node:vm').runInNewContext(
  code.slice(0, code.indexOf('  const sources')) + 'return { price, proceeds }; })();',
  { location: { pathname: '/app/620/' } }
);
assert.equal(price('1 299,50 ₴', 'UAH'), 129950);
assert.equal(price('$1,299.50', 'USD'), 129950);
assert.equal(price('99 руб.', 'UAH'), 0);
assert.equal(price('28.000₫', 'VND'), 2800000);
assert.equal(price('CDN$ 2.49', 'USD'), 0);
assert.equal(price('CDN$ 2.49', 'CAD'), 249);
assert.equal(price('R$ 1.234,56', 'BRL'), 123456);
assert.equal(price('1,93€', 'EUR'), 193);
assert.equal(price('$1.43 USD', 'USD'), 143);
assert.equal(price('PHP 123.45', 'PHP'), 12345);
assert.equal(price('CLP$ 1.300', 'CLP'), 130000);
assert.equal(proceeds(3), 1);
assert.equal(proceeds(9199), 7999);
assert.equal(proceeds(9200), 8000);
assert.equal(proceeds(9201), 8001);
