// 방 번호, 문자 링크, 역할. 방 번호는 # 뒤에만 적는다(# 뒤는 홈페이지 서버로 보내지지 않는다).
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
export const newId = () => hex(10);
// 방 번호 = 보는 번호 36자 + 답하는 비밀 조각 24자. 보기 전용 링크에는 앞 36자만 넣고, 서버는 뒤 조각이 없으면 쓰기를 받지 않는다.
export const OPEN = 36;
export const roomId = () => hex(18) + hex(12);
// 의사 번호: 의사 자리에서 한 번 넣는 숫자 12자리. 앞에 z를 붙여야 목록 전체를 읽는 조건이 된다.
export const cleanCode = s => { const d = (s ?? '').replace(/\D/g, ''); return d.length === 12 ? d : ''; };
export const isRoom = s => /^[0-9a-f]{60}$/.test(s ?? '');
export const roomLink = (href, id) => `${new URL('./', href.split(/[?#]/)[0]).href}#r=${id}`;
// 다른 사람에게 보내는 보기 전용 링크. 비밀 조각이 없어 주소를 고쳐도 답할 수 없다.
export const viewLink = (href, id) => roomLink(href, id.slice(0, OPEN)).replace('#r=', '#v=');
export const isView = hash => (hash ?? '').startsWith('#v=');
export const parseRoom = hash => { const id = /^#[rv]=(.*)$/.exec(hash ?? '')?.[1]; return (isView(hash) ? /^[0-9a-f]{36}$/.test(id) : isRoom(id)) ? id : ''; };
export const cleanPhone = s => { const d = (s ?? '').replace(/[\s()-]/g, ''); return /^0\d{7,11}$/.test(d) ? d : ''; };
export const smsText = link => `[119 항공구급대] 의료지도 요청\n아래 링크를 누르면 환자 상태가 보입니다.\n그 화면에 답을 적어 주세요. 앱 설치는 필요 없습니다.\n${link}`;
export const mobile = s => { const d = cleanPhone(s); return /^(010\d{8}|01[16-9]\d{7,8})$/.test(d) ? d : ''; };
export const shareText = link => `[119 항공구급대] 환자 정보\n아래 링크를 누르면 환자 상태와 의료지도 내역을 볼 수 있습니다.\n${link}`;
export const smsHref = (phone, text, ua) => `sms:${phone}${/iPhone|iPad|iPod/.test(ua) ? '&' : '?'}body=${encodeURIComponent(text)}`;
// 방을 만든 휴대폰은 자기가 보낸 문자의 링크를 눌러도 대원이다. 실수를 막는 장치일 뿐 본인 확인이 아니다.
export const roleOf = (id, myRooms, view = false) => (myRooms.includes(id) ? 'crew' : view ? 'viewer' : 'doctor');
