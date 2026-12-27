# Browser check of the admin: a pub signs up, the admin designs its look, and a singer sees the branded page.
import sys, asyncio, base64, os, datetime, zoneinfo
from playwright.async_api import async_playwright
B, OUT = sys.argv[1], sys.argv[2]
from PIL import Image, ImageDraw
async def main():
    im = Image.new('RGBA', (240, 96), (0, 0, 0, 0)); d = ImageDraw.Draw(im); d.rounded_rectangle((2, 2, 237, 93), 22, outline=(217, 164, 65, 255), width=6); d.ellipse((24, 24, 72, 72), fill=(217, 164, 65, 255)); d.rectangle((92, 40, 214, 56), fill=(246, 239, 224, 255)); im.save('/tmp/yu-logo.png')
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        def watch(pg, tag):
            pg.on('console', lambda m: errs.append((tag, m.text)) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and 'status of 40' not in m.text else None)
            pg.on('pageerror', lambda e: errs.append((tag, 'PAGEERROR ' + str(e))))
        async def signin(ctx, path, fill):
            pg = await ctx.new_page(); watch(pg, path); await pg.goto(B + path)
            for k, v in fill.items(): await pg.fill(k, v)
            await pg.click('button[type=submit]'); await pg.wait_for_selector('text=Check your email'); await pg.click('text=sign in'); return pg
        pubc = await b.new_context(viewport={'width': 1360, 'height': 900})
        pub = await signin(pubc, '/signup?kind=pub', {'#nm': 'The Lantern & Lark', '#tw': 'Gateshead', '#em': 'pub@example.com'})
        await pub.wait_for_url('**/portal'); await pub.wait_for_selector('text=Open tonight')
        await pub.click('nav >> text=Plan and billing'); await pub.wait_for_selector('text=Your own look'); await pub.screenshot(path=OUT + '/20-pub-billing.png', full_page=True)
        print('pub billing card:', (await pub.inner_text('section:has-text("Your own look")')).replace('\n', ' ')[:150])
        # someone who is not an admin
        await pub.goto(B + '/admin'); await pub.wait_for_timeout(700); print('pub at /admin sees:', (await pub.inner_text('body')).replace('\n', ' ')[:70])
        # the admin
        adc = await b.new_context(viewport={'width': 1360, 'height': 900})
        ad = await signin(adc, '/login', {'#em': 'boss@example.com'}); await ad.wait_for_timeout(600); await ad.goto(B + '/admin'); await ad.wait_for_selector('h1:has-text("Accounts")')
        print('admin stats:', ' | '.join([t.replace('\n', ' ') for t in await ad.locator('.stats4 .card').all_inner_texts()]))
        await ad.screenshot(path=OUT + '/21-admin.png')
        await ad.click('text=Add an account'); await ad.click('.pick >> text=Presenter or DJ'); await ad.fill('#nn', 'Quiz & Karaoke Kev'); await ad.fill('#ne', 'kev@example.com'); await ad.fill('#nt', 'Sunderland'); await ad.select_option('#nd', '0')
        await ad.screenshot(path=OUT + '/21b-admin-add.png'); await ad.click('text=Add the account'); await ad.wait_for_selector('.toast.show'); print('add account toast:', await ad.inner_text('.toast'))
        await ad.wait_for_selector('tr:has-text("Quiz & Karaoke Kev")'); print('new row:', (await ad.inner_text('tr:has-text("Quiz & Karaoke Kev")')).replace('\n', ' ').replace('\t', ' ')[:120])
        kevc = await b.new_context(viewport={'width': 1360, 'height': 900}); kev = await signin(kevc, '/login', {'#em': 'kev@example.com'}); await kev.wait_for_url('**/portal'); await kev.wait_for_selector('text=Open tonight'); await kev.click('nav >> text=Plan and billing'); await kev.wait_for_selector('text=free access')
        print('kev billing says:', (await kev.inner_text('section:has-text("Yer Up") p.mut')).replace('\n', ' ')[:80])
        row = ad.locator('tr:has-text("The Lantern & Lark")')
        await row.locator('text=30 more days').click() if await row.locator('text=30 more days').count() else None
        await row.locator('text=Their look').click(); await ad.wait_for_selector('h1:has-text("their look")')
        async def colour(k, v): await ad.fill('#c-' + k, v)
        for k, v in [('ground', '#0f2a1d'), ('ink', '#f6efe0'), ('panel', '#d9a441'), ('panelInk', '#1b1408'), ('card', '#17382a')]: await colour(k, v)
        await ad.select_option('#fd', index=2); await ad.select_option('#sg', 'neon'); await ad.select_option('#pt', 'dots'); await ad.fill('#tg', 'Karaoke every Friday from 8'); await ad.check('.tick input')
        await ad.set_input_files('#lg', '/tmp/yu-logo.png'); await ad.wait_for_timeout(800)
        await ad.fill('#c-ink', '#1d4a36'); await ad.wait_for_timeout(200); print('contrast warning:', ' / '.join(await ad.locator('.preview ~ .banner.warn, .banner.warn[role=status]').all_inner_texts())[:170]); await ad.fill('#c-ink', '#f6efe0')
        await ad.click('text=Save the look'); await ad.wait_for_selector('.toast.show'); print('toast:', await ad.inner_text('.toast'))
        for name in ('Branding fee paid', 'Branded page live'):
            await ad.locator('.set:has-text("' + name + '") button').click(); await ad.wait_for_timeout(500)
        await ad.screenshot(path=OUT + '/22-studio.png', full_page=True)
        print('studio overflowX', await ad.evaluate('document.documentElement.scrollWidth > innerWidth'))
        # the pub opens a night, a singer looks at the branded page
        await pub.goto(B + '/portal'); await pub.wait_for_selector('text=Open requests'); await pub.click('nav >> text=Settings'); await pub.click('.castcard >> nth=4'); await pub.wait_for_selector('.caststory'); print('pub mascot:', await pub.inner_text('.caststory h3')); await pub.click('nav >> text=Live desk'); await pub.wait_for_selector('text=Open requests'); await pub.fill('#stt', datetime.datetime.now(zoneinfo.ZoneInfo('Europe/London')).strftime('%H:%M')); await pub.fill('#fin', (datetime.datetime.now(zoneinfo.ZoneInfo('Europe/London')) + datetime.timedelta(minutes=5)).strftime('%H:%M')); await pub.screenshot(path=OUT + '/22b-open-times.png'); await pub.click('text=Open requests'); await pub.wait_for_selector('text=End the night')
        sc = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); s = await sc.new_page(); watch(s, 'singer')
        await s.goto(B + '/the-lantern-lark'); await s.wait_for_selector('#st'); await s.wait_for_timeout(600)
        await s.wait_for_selector('.mascot.top svg'); print('branded page mascot colours:', await s.evaluate("[...new Set([...document.querySelectorAll('.mascot.top [fill], .mascot.top [stroke]')].flatMap(e=>[e.getAttribute('fill'),e.getAttribute('stroke')]).filter(v=>v&&v!=='none'))].join(' ')"))
        st = await s.evaluate('''()=>{const r=document.querySelector('.themed')||document.body;const c=getComputedStyle(r);return {themed:!!document.querySelector('.themed'),bg:c.backgroundColor,color:c.color,logo:!!document.querySelector('.logo img, img.logo'),foot:(document.querySelector('.foot')||{}).innerText,tag:document.body.innerText.includes('Karaoke every Friday from 8')}}''')
        print('branded singer page:', st)
        await s.fill('#st', 'Valerie'); await s.fill('#sa', 'Amy Winehouse'); await s.screenshot(path=OUT + '/23a-branded-form.png'); await s.click('.ask button[type=submit]'); await s.fill('#nm', 'Dani'); await s.wait_for_timeout(450); await s.screenshot(path=OUT + '/23b-branded-sheet.png'); await s.click('.sheet button[type=submit]'); await s.wait_for_selector('.toast.show'); await s.wait_for_timeout(350); await s.screenshot(path=OUT + '/23c-branded-toast.png')
        await pub.wait_for_selector('.req:has-text("Dani")'); await pub.click('.req:has-text("Dani") >> text=Accept'); await s.wait_for_timeout(1200)
        await s.screenshot(path=OUT + '/23-branded-singer.png'); print('singer overflowX', await s.evaluate('document.documentElement.scrollWidth > innerWidth'))
        # once she has sung, the share card comes in the pub's own look
        await pub.click('text=Done. Call the next singer'); await s.wait_for_selector('.share img'); await s.wait_for_timeout(300); await s.screenshot(path=OUT + '/24-branded-share.png')
        open(OUT + '/24-branded-share-card.png', 'wb').write(base64.b64decode((await s.evaluate("()=>{const i=document.querySelector('.share img'),c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;c.getContext('2d').drawImage(i,0,0);return c.toDataURL('image/png')}")).split(',')[1]))
        print('branded share card shown:', await s.locator('.share img').count(), '| overflowX', await s.evaluate('document.documentElement.scrollWidth > innerWidth'))
        # the list fills: two more singers take the night to its finish, and the next one is told so
        async def also(name, title):
            c2 = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); p2 = await c2.new_page(); watch(p2, 'singer-' + name); await p2.goto(B + '/the-lantern-lark'); await p2.wait_for_selector('#st')
            await p2.fill('#st', title); await p2.click('.ask button[type=submit]'); await p2.fill('#nm', name); await p2.click('.sheet button[type=submit]'); await p2.wait_for_selector('.toast.show'); return p2
        print('desk before:', ' | '.join(await pub.locator('.head .chip').all_inner_texts()))
        await also('Sam', 'Jolene'); await also('Uma', 'Creep')
        vc = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); vic = await vc.new_page(); watch(vic, 'singer-vic'); await vic.goto(B + '/the-lantern-lark'); await vic.wait_for_selector('.fullup'); await vic.wait_for_timeout(700)
        print('full page:', await vic.locator('.fullup .flaps').get_attribute('aria-label'), '|', await vic.inner_text('.fullup .song'), '| form shown:', await vic.locator('#st').count(), '| overflowX', await vic.evaluate('document.documentElement.scrollWidth > innerWidth')); await vic.screenshot(path=OUT + '/25-full.png')
        await pub.wait_for_selector('text=List full'); print('desk when full:', ' | '.join(await pub.locator('.head .chip').all_inner_texts()), '|', (await pub.inner_text('.banner'))[:150]); await pub.screenshot(path=OUT + '/26-desk-full.png')
        await pub.click('text=Let more in'); await vic.wait_for_selector('#st'); print('after "let more in": form shown', await vic.locator('#st').count(), '| full sign', await vic.locator('.fullup').count())
        # support access, logged
        await ad.click('nav >> text=Accounts'); await ad.wait_for_selector('tr:has-text("The Lantern & Lark")'); print('row:', (await ad.inner_text('tr:has-text("The Lantern & Lark")')).replace('\n', ' ').replace('\t', ' ')[:130])
        await ad.locator('tr:has-text("The Lantern & Lark") >> text=Suspend').click(); await ad.wait_for_timeout(600)
        s2 = await sc.new_page(); await s2.goto(B + '/the-lantern-lark'); await s2.wait_for_timeout(900); print('suspended page says:', (await s2.inner_text('body')).replace('\n', ' ')[:90])
        await ad.locator('tr:has-text("The Lantern & Lark") >> text=Reactivate').click(); await ad.wait_for_timeout(500)
        await ad.click('nav >> text=Activity'); await ad.wait_for_selector('h1:has-text("Activity")'); await ad.wait_for_timeout(500)
        print('admin log:', ' | '.join((await ad.locator('section:has-text("Admin log") tbody tr td:nth-child(2) b').all_inner_texts())[:8]))
        await ad.screenshot(path=OUT + '/24-activity.png')
        print('errors', errs); await b.close()
asyncio.run(main())
