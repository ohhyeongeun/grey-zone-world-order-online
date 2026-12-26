"""온라인 월드의 고정 데이터(시작 유형·품목·조직·계약·업종·보안 조치). 모두 게임 내부 가상 값이다."""

STAT_KEYS = ["analysis", "osint", "economics", "diplomacy", "security", "leadership", "influence", "tech"]
STAT_KO = {"analysis": "분석력", "osint": "공개정보 수집", "economics": "경제 이해", "diplomacy": "외교·협상",
           "security": "보안 역량", "leadership": "리더십", "influence": "영향력", "tech": "기술"}

# 14개 시작 유형 — 처음부터 국가 지도자가 아니라 개인에서 출발한다
ARCHETYPES = [
    {"id": "citizen", "ko": "일반 시민", "cash": 3000, "play": "생활 기반을 다지며 무엇이든 될 수 있는 출발점", "bonus": {"influence": 5}},
    {"id": "student", "ko": "대학생", "cash": 1500, "play": "교육 투자 효율이 높고 성장 속도가 빠름", "bonus": {"analysis": 8, "tech": 5}},
    {"id": "journalist", "ko": "기자", "cash": 2500, "play": "출처 검증·보고서 판매에 강함", "bonus": {"osint": 12, "influence": 8}},
    {"id": "researcher", "ko": "연구원", "cash": 3500, "play": "분석보고서 품질과 정확도 평판", "bonus": {"analysis": 14, "economics": 6}},
    {"id": "civil_servant", "ko": "공무원", "cash": 4000, "play": "안정적 급여, 정책·외교 경로", "bonus": {"diplomacy": 8, "leadership": 4}},
    {"id": "veteran", "ko": "예비역 장교", "cash": 4500, "play": "위기 대응·조직 운영", "bonus": {"leadership": 12, "security": 6}},
    {"id": "diplomat", "ko": "외교관 지망생", "cash": 3000, "play": "협상·국제기구 네트워크", "bonus": {"diplomacy": 14}},
    {"id": "entrepreneur", "ko": "창업가", "cash": 6000, "play": "기업 설립·고용에 유리", "bonus": {"leadership": 6, "economics": 8}},
    {"id": "investor", "ko": "개인 투자자", "cash": 9000, "play": "자본이 많지만 정보 비대칭에 취약", "bonus": {"economics": 12}},
    {"id": "security_engineer", "ko": "보안 엔지니어", "cash": 5000, "play": "개인·조직 보안 점수와 보안 계약", "bonus": {"security": 15, "tech": 8}},
    {"id": "data_analyst", "ko": "데이터 분석가", "cash": 4500, "play": "통계·시계열 분석 계약", "bonus": {"analysis": 10, "tech": 6}},
    {"id": "ngo_worker", "ko": "NGO 활동가", "cash": 2000, "play": "인도주의 신뢰와 국제 협력", "bonus": {"diplomacy": 6, "influence": 6}},
    {"id": "politico", "ko": "정치 지망생", "cash": 3000, "play": "여론·조직 정치(추상화된 영향력 경쟁)", "bonus": {"influence": 14}},
    {"id": "logistics", "ko": "물류 전문가", "cash": 4000, "play": "공급망·해운 계약에 강함", "bonus": {"economics": 6, "osint": 6}},
]
ARCH_BY_ID = {a["id"]: a for a in ARCHETYPES}

# 개인 자산 품목(실제 상품·서비스와 무관한 게임 아이템)
ITEMS = [
    {"id": "laptop", "ko": "업무용 노트북", "price": 800, "effect": "분석 +3", "stat": {"analysis": 3}},
    {"id": "server", "ko": "개인 서버", "price": 2500, "effect": "기술 +5, 보안 위험 노출 +", "stat": {"tech": 5}},
    {"id": "course_osint", "ko": "공개정보 분석 교육", "price": 1200, "effect": "공개정보 수집 +6", "stat": {"osint": 6}},
    {"id": "course_econ", "ko": "경제분석 교육", "price": 1200, "effect": "경제 이해 +6", "stat": {"economics": 6}},
    {"id": "course_lang", "ko": "외국어 과정", "price": 1000, "effect": "외교·협상 +5", "stat": {"diplomacy": 5}},
    {"id": "insurance", "ko": "생활 보험", "price": 600, "effect": "사고 발생 시 손실 감소", "stat": {}},
    {"id": "hw_key", "ko": "하드웨어 보안키(가상)", "price": 300, "effect": "계정 보호 점수 +", "stat": {"security": 2}},
    {"id": "office", "ko": "소형 사무실", "price": 5000, "effect": "리더십 +4, 기업 매출 보정", "stat": {"leadership": 4}},
    {"id": "apartment", "ko": "주거용 부동산", "price": 20000, "effect": "생활비 절감", "stat": {}},
]
ITEM_BY_ID = {i["id"]: i for i in ITEMS}

ORG_TYPES = [
    {"id": "research", "ko": "연구소·싱크탱크"}, {"id": "media", "ko": "언론사"}, {"id": "company_union", "ko": "기업 연합"},
    {"id": "ngo", "ko": "비정부기구"}, {"id": "security", "ko": "보안 전문 조직"}, {"id": "intel_agency", "ko": "가상 정보기관"},
    {"id": "party", "ko": "가상 정당(추상화된 영향력 경쟁)"}, {"id": "alliance", "ko": "가상 국가 연합"},
    {"id": "nonstate", "ko": "가상 비국가 행위자(추상화)"},
]
ORG_TYPE_KO = {o["id"]: o["ko"] for o in ORG_TYPES}
ORG_FOUND_COST = 1000

CONTRACT_KINDS = [
    {"id": "research", "ko": "분석 용역"}, {"id": "translation", "ko": "번역·요약"}, {"id": "security_audit", "ko": "가상 보안 점검"},
    {"id": "logistics", "ko": "물류 컨설팅"}, {"id": "employment", "ko": "단기 고용"}, {"id": "loan", "ko": "개인 대출"},
    {"id": "data", "ko": "가상 데이터셋 제작"},
]
CONTRACT_KO = {k["id"]: k["ko"] for k in CONTRACT_KINDS}

SECTORS = [
    {"id": "software", "ko": "소프트웨어", "base": 120, "beta": {"gpr": -0.2}},
    {"id": "logistics", "ko": "해운·물류", "base": 140, "beta": {"freight": 0.4}},
    {"id": "energy", "ko": "에너지 트레이딩", "base": 150, "beta": {"oil": 0.5}},
    {"id": "consulting", "ko": "리스크 컨설팅", "base": 110, "beta": {"gpr": 0.4}},
    {"id": "media", "ko": "미디어", "base": 90, "beta": {"gpr": 0.2}},
    {"id": "security", "ko": "보안 서비스", "base": 130, "beta": {"gpr": 0.3}},
    {"id": "food", "ko": "식품 유통", "base": 100, "beta": {"oil": -0.2}},
]
SECTOR_BY_ID = {s["id"]: s for s in SECTORS}
COMPANY_MIN_CAPITAL = 5000

# 개인 디지털 보안(게임 내 가상 상태) — 실제 기기·계정과 무관
SEC_LABELS = {"account": "계정 보호", "device": "기기 관리", "backup": "백업", "network": "네트워크 위생",
              "phishing": "피싱 대응 훈련", "privacy": "개인정보 노출 관리", "ir_readiness": "사고 대응 준비도"}
SEC_ACTIONS = [
    {"id": "mfa", "ko": "2단계 인증 설정(게임 내)", "cost": 0, "eff": {"account": 25}},
    {"id": "patch", "ko": "기기 업데이트 적용", "cost": 50, "eff": {"device": 20}},
    {"id": "backup", "ko": "오프라인 백업 구성", "cost": 150, "eff": {"backup": 30}},
    {"id": "vpn", "ko": "네트워크 설정 점검", "cost": 100, "eff": {"network": 20}},
    {"id": "training", "ko": "피싱 대응 훈련", "cost": 120, "eff": {"phishing": 25}},
    {"id": "privacy", "ko": "공개 프로필 정리", "cost": 0, "eff": {"privacy": 20}},
    {"id": "drill", "ko": "사고 대응 모의훈련", "cost": 200, "eff": {"ir_readiness": 30}},
]
SEC_ACTION_BY_ID = {a["id"]: a for a in SEC_ACTIONS}
# 게임 내 추상 위협(실제 공격 기법 묘사 없음)
SEC_THREATS = [
    ("phishing", "가상 피싱 메일 캠페인이 게임 내에서 유행"), ("device", "가상 기기 취약점 공지"),
    ("account", "가상 계정 대입 시도 증가"), ("backup", "가상 랜섬웨어 경보"), ("privacy", "가상 정보 유출 사건 보도"),
]

LIVING_COST = 40          # 일 생활비
INCOME_TAX = 12           # 급여 소득세 %
DEPOSIT_RATE_BP = 3       # 일 예금이자(베이시스포인트, 0.03%)
EXCHANGE_FEE_PCT = 5      # 정보거래소 수수료
PURCHASE_AUTO_RELEASE_H = 72
