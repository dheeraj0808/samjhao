try {
  JSON.parse('<!DOCTYPE html>');
} catch (err) {
  console.error(err);
}
try {
  JSON.parse('<html>');
} catch (err) {
  console.error(err);
}
console.log('still running');
