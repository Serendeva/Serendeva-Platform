// Root Prettier config. Referenced by relative path because the repo root is not a
// workspace member that depends on @serendeva/config (so it isn't in root node_modules).
module.exports = require('./packages/config/prettier/index.js');
