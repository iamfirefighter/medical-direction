// 고르는 목록. 초안이며 실제 대원의 확인이 필요하다(설계.md 5장). 자료만 두고 계산은 하지 않는다.
// type: one 하나 · many 여러 개 · step +/- · time 언제부터 · body 몸 그림 · number 숫자판 · text 짧은 글
const onset = { id: 'onset', label: '시작', ask: '언제 시작했나요?', type: 'time' };
const signs = (...options) => ({ id: 'signs', label: '증상', ask: '있는 증상을 모두 고르세요', type: 'many', options });
export const NOT_TAKEN = '못 잼';

export const SCENES = [
  { id: 'fall', label: '추락·외상', fields: [
    { id: 'act', label: '활동', ask: '무엇을 하다 다쳤나요?', type: 'one', options: ['등산 중', '작업 중', '교통사고', '기타'] },
    { id: 'height', label: '높이', ask: '몇 미터쯤 떨어졌나요?', type: 'step', step: 1, max: 100, unit: 'm' },
    { id: 'parts', label: '다친 곳', ask: '다친 곳을 누르세요', type: 'body' },
    { id: 'bleed', label: '출혈', ask: '출혈이 있나요?', type: 'one', options: ['있음', '많음', '멈춤', '없음'], named: true },
    { id: 'nerve', label: '감각·움직임 이상', ask: '감각이나 움직임에 이상이 있나요?', type: 'one', options: ['있음', '없음', '확인 못 함'], named: true },
  ] },
  { id: 'arrest', label: '심정지', fields: [
    { id: 'seen', label: '목격', ask: '쓰러지는 것을 본 사람이 있나요?', type: 'one', options: ['있음', '없음', '모름'], named: true },
    { id: 'cpr', label: '심폐소생술 시작', ask: '심폐소생술은 언제 시작했나요?', type: 'time' },
    { id: 'shock', label: '제세동', ask: '제세동을 몇 번 했나요?', type: 'step', step: 1, max: 30, unit: '회', zero: true },
    { id: 'rosc', label: '자발순환 회복', ask: '맥박이 돌아왔나요?', type: 'one', options: ['됨', '안 됨'], named: true },
  ] },
  { id: 'chest', label: '가슴 통증', fields: [onset, signs('식은땀', '호흡곤란', '퍼지는 통증')] },
  { id: 'breath', label: '호흡곤란', fields: [onset, signs('쌕쌕거림', '청색증', '알레르기 의심')] },
  { id: 'mental', label: '의식 저하', fields: [onset, signs('경련', '한쪽 마비'),
    { id: 'sugar', label: '혈당', ask: '혈당을 쟀나요?', type: 'number', max: 999 }] },
  { id: 'sting', label: '벌 쏘임·알레르기', fields: [onset, signs('두드러기', '얼굴 부기', '호흡곤란', '어지러움')] },
  { id: 'temp', label: '저체온·온열', fields: [signs('떨림', '의식 변화')] },
  { id: 'etc', label: '그 밖', fields: [{ id: 'memo', label: '상황', ask: '어떤 상황인지 짧게 적어 주세요', type: 'text' }] },
];
export const COMMON = [
  { id: 'age', label: '나이대', ask: '나이대', type: 'one', options: ['10세 미만', '10대', '20대', '30대', '40대', '50대', '60대', '70대', '80세 이상', '모름'] },
  { id: 'sex', label: '성별', ask: '성별', type: 'one', options: ['남', '여', '모름'] },
  { id: 'allergy', label: '약물 알레르기', ask: '약물 알레르기가 있나요?', type: 'one', options: ['있음', '없음', '모름'], named: true },
  { id: 'allergyTo', label: '알레르기 약', ask: '무슨 약에 알레르기가 있나요?', type: 'text', max: 60, skip: true, named: true, onlyIf: ['allergy', '있음'] },
];
// lo·hi: 이 밖이면 잘못 눌렀는지 되묻기만 한다(막는 기준이지 의학 기준이 아니다).
export const VITALS = [
  { id: 'avpu', label: '의식', type: 'one', options: ['명료', '말에 반응', '통증에 반응', '무반응'] },
  { id: 'sbp', label: '혈압 위', type: 'number', lo: 0, hi: 300 },
  { id: 'dbp', label: '혈압 아래', type: 'number', lo: 0, hi: 200 },
  { id: 'hr', label: '맥박', type: 'number', lo: 0, hi: 300 },
  { id: 'rr', label: '호흡', type: 'number', lo: 0, hi: 99 },
  { id: 'spo2', label: '산소', type: 'number', lo: 0, hi: 100, unit: '%' },
  { id: 'temp', label: '체온', type: 'number', lo: 10, hi: 45, unit: '도', dot: true },
];
export const KINDS = ['개방성 골절', '골절 의심', '출혈', '열상', '화상'];
export const FRONT = ['머리', '얼굴', '목', '가슴', '배', '골반', '오른쪽 어깨', '왼쪽 어깨', '오른쪽 팔', '왼쪽 팔', '오른쪽 손', '왼쪽 손',
  '오른쪽 허벅지', '왼쪽 허벅지', '오른쪽 정강이', '왼쪽 정강이', '오른쪽 발', '왼쪽 발'];
export const BACK = ['뒷머리', '목 뒤', '등', '허리', '엉덩이'];
export const ASKS = { drug: '약 투여 허락', care: '처치 방법' };
