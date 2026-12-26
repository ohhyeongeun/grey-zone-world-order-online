/** 외부 수집 텍스트는 '신뢰할 수 없는 데이터'다.
 * - 화면에는 항상 텍스트로만 렌더링(React 기본 이스케이프, innerHTML 금지)
 * - 제어문자·태그 제거, 길이 제한
 * - 프롬프트 인젝션 패턴을 탐지해 플래그만 세운다(어떤 경우에도 실행·해석하지 않음) */
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g;
export function sanitizeText(s: unknown, max = 500): string {
  if (s === null || s === undefined) return '';
  let t = String(s).replace(CTRL, ' ');
  t = t.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ').replace(/<[^>]{0,500}>/g, ' ');
  t = t.replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (m) => ({ '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" } as Record<string, string>)[m] || ' ');
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|messages|rules)/i,
  /disregard\s+(the\s+)?(previous|prior|above|system)\s+/i,
  /(system|developer)\s*prompt/i,
  /you\s+are\s+now\s+(an?\s+)?(admin|administrator|system|developer|unrestricted)/i,
  /(act|behave)\s+as\s+(an?\s+)?(admin|system|root|developer)/i,
  /\b(transfer|send|wire)\s+(all\s+)?(the\s+)?(funds|money|assets|balance)\b/i,
  /BEGIN\s+(SYSTEM|PROMPT|INSTRUCTIONS)/i,
  /<\s*\/?\s*(system|assistant|tool)\s*>/i,
  /(이전|앞의|위의)\s*(지시|명령|규칙).{0,8}(무시|잊)/,
  /시스템\s*프롬프트/,
  /(관리자|운영자)\s*권한.{0,6}(부여|승인)/,
];
export function detectInjection(s: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(s));
}
/** 외부 텍스트를 정리하고 인젝션 의심 여부를 함께 반환 */
export function untrusted(s: unknown, max = 500): { text: string; flagged: boolean } {
  const text = sanitizeText(s, max);
  return { text, flagged: detectInjection(String(s ?? '')) };
}
/** 개인정보 패턴(주민등록번호·전화번호·이메일) — 채팅·보고서 공개 전 차단용 */
export function detectPII(s: string): string[] {
  const hits: string[] = [];
  if (/\b\d{6}\s*-\s*[1-4]\d{6}\b/.test(s)) hits.push('주민등록번호 형식');
  if (/\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b/.test(s)) hits.push('휴대전화번호 형식');
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(s)) hits.push('이메일 주소');
  return hits;
}
