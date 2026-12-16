const small = 'Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' ');
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function words(n) {
  if (n < 20) return small[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? '-' + small[n % 10] : '');
  for (const [value, name] of [[1e7,'Crore'],[1e5,'Lakh'],[1000,'Thousand'],[100,'Hundred']]) {
    if (n >= value) return words(Math.floor(n/value))+' '+name+(n%value?' '+words(n%value):'');
  }
}
export function amountInWords(value) {
  const paise = Math.round(Number(value)*100);
  if (!Number.isSafeInteger(paise) || paise < 0) return '';
  return 'Rupees '+words(Math.floor(paise/100))+(paise%100?' and '+words(paise%100)+' Paise':'')+' Only.';
}
