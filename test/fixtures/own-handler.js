process.on('uncaughtException', () => {
  console.log('my handler ran');
  process.exit(3);
});
const x = undefined;
x.y;
