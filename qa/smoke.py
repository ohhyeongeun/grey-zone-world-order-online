import sys, json, asyncio
from playwright.async_api import async_playwright
URL = sys.argv[1]; OUT = sys.argv[2]
TABS = ['GLOBAL MAP','CONFLICTS','INTELLIGENCE','ECONOMY','DEFENSE INDUSTRY','MARKETS','SUPPLY CHAIN','ENERGY','DIPLOMACY','HUMANITARIAN','RECONSTRUCTION','REPORTS','SIMULATION','DATABASE','ONLINE']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'])
        res = {}
        for mode in ['LIVE','CAMPAIGN','REPLAY','SANDBOX']:
            pg = await b.new_page(viewport={'width':1440,'height':900})
            errs = []
            pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
            pg.on('console', lambda m: errs.append('CONSOLE '+m.text) if m.type=='error' else None)
            await pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(('file:','data:','blob:','http://127.0.0.1')) else r.abort())
            await pg.goto(URL); await pg.wait_for_timeout(600)
            await pg.click(f'[data-testid=mode-{mode}]'); await pg.click('[data-testid=start]')
            await pg.wait_for_timeout(2500)
            if mode=='LIVE': await pg.screenshot(path=f'{OUT}/live_map.png')
            for t in TABS:
                await pg.click(f'nav.tabs button:has-text("{t}")'); await pg.wait_for_timeout(250)
                if mode=='LIVE' and t in ('INTELLIGENCE','ECONOMY','DEFENSE INDUSTRY','DATABASE'): await pg.screenshot(path=f'{OUT}/live_{t.split()[0].lower()}.png')
            await pg.click('nav.tabs button:has-text("GLOBAL MAP")')
            # 사건 선택 + 시간 진행
            evs = await pg.locator('.ev').count()
            if evs: await pg.locator('.ev').first.click(); await pg.wait_for_timeout(300)
            for _ in range(3):
                await pg.click('.hud-t button:has-text("+1일")'); await pg.wait_for_timeout(200)
                if await pg.locator('[data-testid=decision] .choices button').count():
                    await pg.locator('[data-testid=decision] .choices button').first.click()
            await pg.screenshot(path=f'{OUT}/{mode.lower()}_after.png')
            res[mode] = {'events': evs, 'feedCount': await pg.locator('.feed-h span').inner_text(), 'errors': errs[:20]}
            await pg.close()
        # 모바일
        pg = await b.new_page(viewport={'width':390,'height':844})
        merr=[]; pg.on('pageerror', lambda e: merr.append(str(e)))
        await pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(('file:','data:','blob:')) else r.abort())
        await pg.goto(URL); await pg.click('[data-testid=start]'); await pg.wait_for_timeout(2000)
        await pg.screenshot(path=f'{OUT}/mobile.png'); res['mobile_errors']=merr
        await b.close()
        print(json.dumps(res, ensure_ascii=False, indent=1))
asyncio.run(main())
