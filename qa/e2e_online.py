"""2계정 동시 접속 E2E: 실제 서버(uvicorn) + 빌드된 클라이언트를 두 개의 독립 브라우저 컨텍스트로 조작한다."""
import asyncio, json, sys, uuid
from playwright.async_api import async_playwright
BASE = sys.argv[1]; OUT = sys.argv[2]
PW = "correct-horse-9"
async def signup(pg, user):
    await pg.goto(BASE); await pg.click('[data-testid=start]'); await pg.wait_for_timeout(1500)
    await pg.click('nav.tabs button:has-text("ONLINE")'); await pg.wait_for_selector('[data-testid=username]')
    await pg.click('[data-testid=auth-switch]')
    await pg.fill('[data-testid=username]', user); await pg.fill('[data-testid=password]', PW); await pg.click('[data-testid=auth-submit]')
    await pg.wait_for_selector('[data-testid=auth-msg]:has-text("가입 완료")')
    await pg.fill('[data-testid=password]', PW); await pg.click('[data-testid=auth-submit]')
    await pg.wait_for_selector('[data-testid=char-name]')
    await pg.fill('[data-testid=char-name]', 'C' + user); await pg.click('[data-testid=arch-researcher]'); await pg.click('[data-testid=char-create]')
    await pg.wait_for_selector('[data-testid=cash]')
async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        ca, cb = await b.new_context(viewport={'width':1440,'height':900}), await b.new_context(viewport={'width':1440,'height':900})
        pa, pb = await ca.new_page(), await cb.new_page()
        errs = []
        for pg in (pa, pb):
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('dialog', lambda d: asyncio.ensure_future(d.dismiss()))
        sfx = uuid.uuid4().hex[:5]; A, B = f'alice{sfx}', f'bob{sfx}'
        await asyncio.gather(signup(pa, A), signup(pb, B))
        res['cash_A'] = await pa.inner_text('[data-testid=cash]')
        # 채팅
        for pg in (pa, pb): await pg.click('[data-testid=nav-chat]')
        await pa.wait_for_timeout(1200)
        await pa.fill('[data-testid=chat-input]', '호르무즈 운임 데이터 공유합니다'); await pa.click('[data-testid=chat-send]')
        await pb.wait_for_selector('[data-testid=chat-list] li:has-text("호르무즈 운임 데이터 공유합니다")', timeout=8000)
        res['chat_delivered_to_B'] = True
        await pa.fill('[data-testid=chat-input]', '연락처 010-2222-3333'); await pa.click('[data-testid=chat-send]')
        await pa.wait_for_timeout(500)
        res['pii_blocked_client'] = await pb.locator('[data-testid=chat-list] li:has-text("010-2222")').count() == 0
        # 조직: A 설립 → B 가입
        await pa.click('[data-testid=nav-orgs]'); await pa.fill('[data-testid=org-name]', f'해협연구소{sfx}')
        await pa.fill('label:has-text("설립 목적") input', '해상 물류 공개정보 분석'); await pa.click('[data-testid=org-create]')
        await pa.wait_for_selector(f'[data-testid="org-해협연구소{sfx}"]')
        await pb.click('[data-testid=nav-orgs]'); await pb.wait_for_selector(f'[data-testid="join-해협연구소{sfx}"]'); await pb.click(f'[data-testid="join-해협연구소{sfx}"]')
        await pb.wait_for_selector(f'[data-testid="org-해협연구소{sfx}"]:has-text("회원 2")')
        res['org_join'] = True
        # 보고서 거래: A 작성·판매 → B 구매·확인
        await pa.click('[data-testid=nav-exchange]')
        await pa.fill('[data-testid=rep-title]', f'해협 평가{sfx}'); await pa.fill('[data-testid=rep-summary]', '단기 차질 가능성 중간')
        await pa.fill('[data-testid=rep-body]', f'{sfx} 통항량 감소와 보험료 상승을 근거로 단기 공급 차질 가능성을 중간으로 평가한다. 선사 공지 확인 필요.')
        await pa.click('[data-testid=rep-create]'); await pa.wait_for_selector(f'[data-testid="list-해협 평가{sfx}"]'); await pa.click(f'[data-testid="list-해협 평가{sfx}"]')
        await pb.click('[data-testid=nav-exchange]'); await pb.wait_for_selector(f'[data-testid="buy-해협 평가{sfx}"]', timeout=8000)
        await pb.click(f'[data-testid="buy-해협 평가{sfx}"]'); await pb.wait_for_selector(f'[data-testid="confirm-해협 평가{sfx}"]')
        await pb.click(f'[data-testid="confirm-해협 평가{sfx}"]'); await pb.wait_for_timeout(800)
        await pa.click('[data-testid=nav-home]'); await pa.wait_for_timeout(800)
        res['cash_A_after_sale'] = await pa.inner_text('[data-testid=cash]')
        # 계약: B가 A에게 분석 용역 제안(B=의뢰인) → A 수락 → B 입금 → A 납품 → B 승인
        await pb.click('[data-testid=nav-contracts]'); await pb.fill('[data-testid=c-counterparty]', A); await pb.fill('[data-testid=c-title]', f'공급망{sfx}')
        await pb.fill('[data-testid=c-amount]', '250'); await pb.click('[data-testid=c-create]')
        await pa.click('[data-testid=nav-contracts]'); await pa.wait_for_selector(f'[data-testid="accept-공급망{sfx}"]', timeout=8000); await pa.click(f'[data-testid="accept-공급망{sfx}"]')
        await pb.wait_for_selector(f'[data-testid="fund-공급망{sfx}"]', timeout=8000); await pb.click(f'[data-testid="fund-공급망{sfx}"]')
        await pa.wait_for_selector(f'[data-testid="deliver-공급망{sfx}"]', timeout=8000); await pa.click(f'[data-testid="deliver-공급망{sfx}"]')
        await pb.wait_for_selector(f'[data-testid="approve-공급망{sfx}"]', timeout=8000); await pb.click(f'[data-testid="approve-공급망{sfx}"]')
        await pa.wait_for_selector(f'[data-testid="cstatus-공급망{sfx}"]:has-text("completed")', timeout=8000)
        res['contract_completed'] = True
        await pa.click('[data-testid=nav-home]'); await pa.wait_for_timeout(800)
        res['cash_A_final'] = await pa.inner_text('[data-testid=cash]')
        await pa.screenshot(path=f'{OUT}/online_A.png'); await pb.click('[data-testid=nav-chat]'); await pb.wait_for_timeout(400); await pb.screenshot(path=f'{OUT}/online_B_chat.png')
        # 서버 연결 시 DATABASE 탭: 서버 출처 상태
        await pa.click('nav.tabs button:has-text("DATABASE")'); await pa.wait_for_timeout(500); await pa.screenshot(path=f'{OUT}/online_db.png')
        res['page_errors'] = errs
        await b.close()
    print(json.dumps(res, ensure_ascii=False, indent=1))
asyncio.run(main())
