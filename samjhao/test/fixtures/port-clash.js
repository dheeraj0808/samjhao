const http = require('http');
const a = http.createServer().listen(0, () => {
  const b = http.createServer();
  b.listen(a.address().port);
});
