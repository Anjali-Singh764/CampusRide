const enrollmentPattern = /^(?:\d{2}(?:BT04D?|BC03|BB03)\d{3}|\d{2}UGDT\d{4})$/;
const studentEmail = enrollment => `${enrollment.trim().toLowerCase()}@dsatm.ac.in`;

function routeNumber(routeCode) {
  const match = /(?:^|\D)(\d{1,2})$/.exec(String(routeCode));
  const number = Number(match?.[1]);
  if (!Number.isInteger(number) || number < 1 || number > 13) throw new Error('Bus passes require a route numbered 1 to 13.');
  return String(number).padStart(2, '0');
}

function busPassId(routeCode, sequence) {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 999) throw new Error('Route bus pass sequence must be between 1 and 999.');
  return `DSATM-${routeNumber(routeCode)}-${String(sequence).padStart(3, '0')}`;
}
module.exports = { enrollmentPattern, studentEmail, routeNumber, busPassId };
