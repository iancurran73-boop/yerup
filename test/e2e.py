# Browser check of a whole night. Run test/e2e.sh, which starts a throwaway server first.
import sys, os, asyncio, base64
from playwright.async_api import async_playwright
B, OUT = sys.argv[1], sys.argv[2]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); errs = []
        def watch(pg, tag):
            pg.on('console', lambda m: errs.append((tag, m.text)) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and '401' not in m.text and '40' not in m.text[:60] else None)
            pg.on('pageerror', lambda e: errs.append((tag, 'PAGEERROR ' + str(e))))
        desk = await b.new_context(viewport={'width': 1360, 'height': 900})
        po = await desk.new_page(); watch(po, 'portal')
        await po.goto(B + '/signup'); await po.fill('#nm', 'Karaoke with Kaz'); await po.fill('#hs', 'Kaz'); await po.fill('#tw', 'Newcastle'); await po.fill('#em', 'kaz@example.com')
        await po.screenshot(path=OUT + '/01-signup.png'); await po.click('button[type=submit]'); await po.wait_for_selector('text=Check your email')
        await po.click('text=sign in'); await po.wait_for_url('**/portal'); await po.wait_for_selector('text=Open tonight')
        await po.click('text=Gigs'); await po.fill('#gv', 'The Lantern & Lark'); await po.fill('#gt', 'Newcastle'); await po.click('text=Add the gig'); await po.wait_for_selector('.gig')
        await po.click('text=Live desk'); await po.select_option('#gg', index=1); await po.screenshot(path=OUT + '/02-open.png'); await po.fill('#fin', ''); await po.click('text=Open requests'); await po.wait_for_selector('text=Taking requests')
        # singers on phones
        async def singer(name):
            c = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); pg = await c.new_page(); watch(pg, 'singer-' + name)
            await pg.goto(B + '/karaoke-with-kaz'); await pg.wait_for_selector('#st'); return pg
        async def ask(pg, name, title, artist=''):
            await pg.fill('#st', title); await pg.fill('#sa', artist); await pg.click('.ask button[type=submit]')
            if await pg.locator('#nm').count(): await pg.fill('#nm', name); await pg.click('.sheet button[type=submit]')
            await pg.wait_for_selector('.toast.show')
        dani = await singer('dani'); await ask(dani, 'Dani', 'Valerie', 'Amy Winehouse')
        priya = await singer('priya'); await ask(priya, 'Priya', 'Dancing Queen', 'ABBA')
        await po.wait_for_selector('.req >> nth=1'); await po.screenshot(path=OUT + '/03-desk-pending.png')
        await po.click('.req:has-text("Dani") >> text=Accept'); await po.wait_for_selector('.now'); await po.click('.req:has-text("Priya") >> text=Accept'); await po.wait_for_timeout(400)
        await ask(priya, 'Priya', '9 to 5', 'Dolly Parton'); await po.click('.req:has-text("Priya") >> text=Accept'); await po.wait_for_timeout(300)
        ian = await singer('ian'); await ian.click('summary'); await ian.fill('#du', 'Lauren'); await ian.fill('#dn', 'For the bar staff'); await ian.click('[aria-label=Higher]'); await ian.click('[aria-label=Higher]')
        await ask(ian, 'Ian', '<b>Angels</b>', 'Robbie Williams'); await po.wait_for_selector('.req:has-text("Ian")')
        print('dedication on desk:', await po.inner_text('.req:has-text("Ian") .note'))
        print('desk chips:', ' | '.join(await po.locator('.req:has-text("Ian") .chip').all_inner_texts()), '| injected:', await po.locator('.req h3 b').count())
        await po.click('.req:has-text("Ian") >> text=Accept'); await po.wait_for_timeout(500)
        print('list:', ' | '.join([t.replace('\n', ' ') for t in await po.locator('.q li .t b').all_inner_texts()]))
        await ian.wait_for_selector('.flaps'); await ian.wait_for_timeout(700)
        print('ian flaps:', await ian.locator('.flaps').first.get_attribute('aria-label'), '|', await ian.inner_text('.sign .line'))
        await ian.screenshot(path=OUT + '/04-singer-in.png'); await ian.click('text=The list'); await ian.wait_for_timeout(200); await ian.screenshot(path=OUT + '/05-singer-list.png')
        await po.screenshot(path=OUT + '/06-desk-list.png')
        rob = await singer('rob'); await ask(rob, 'Rob', 'Blaydon Races'); await po.click('.req:has-text("Rob") >> text=Decline'); await po.click('text=Do not have it'); await rob.wait_for_selector('text=Pick another')
        print('rob:', await rob.inner_text('.sign .line')); await rob.screenshot(path=OUT + '/07-singer-declined.png')
        await po.click('text=Done. Call the next singer'); await po.wait_for_timeout(400); await ian.wait_for_timeout(500)
        print('after next, ian flaps:', await ian.locator('.flaps').first.get_attribute('aria-label'), '| dani:', await dani.locator('.sign').count())
        # film reminder for the singer who is next, and a share card for the one who has just sung
        print('film line:', await ian.inner_text('.sign .film')); await ian.screenshot(path=OUT + '/16-film.png')
        await dani.wait_for_selector('.share img'); await dani.wait_for_timeout(300); await dani.screenshot(path=OUT + '/16-share.png')
        open(OUT + '/16-share-card.png', 'wb').write(base64.b64decode((await dani.evaluate("()=>{const i=document.querySelector('.share img'),c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;c.getContext('2d').drawImage(i,0,0);return c.toDataURL('image/png')}")).split(',')[1]))
        print('share card:', await dani.inner_text('.share h2'), '|', ' / '.join(await dani.locator('.share .act > *').all_inner_texts()), '| overflowX', await dani.evaluate('document.documentElement.scrollWidth > innerWidth'), '| img', await dani.evaluate("(()=>{const i=document.querySelector('.share img');return [i.naturalWidth,i.naturalHeight]})()"))
        await dani.click('.share >> text=Not now'); await dani.reload(); await dani.wait_for_selector('#st'); await dani.wait_for_timeout(600); print('card after "not now" and a reload:', await dani.locator('.share').count())
        # the pub TV screen
        tvc = await b.new_context(viewport={'width': 1920, 'height': 1080}); tv = await tvc.new_page(); watch(tv, 'screen'); await tv.goto(B + '/karaoke-with-kaz/screen'); await tv.wait_for_selector('.tv-now h1')
        print('screen: now', await tv.inner_text('.tv-now h1'), '| next', ' / '.join(await tv.locator('.tv-next li b').all_inner_texts()), '| qr', await tv.locator('.tv-qr svg').count(), '| overflow', await tv.evaluate('document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight'))
        await tv.screenshot(path=OUT + '/15-screen.png')
        print('singer alert line:', await ian.inner_text('.sign .hint') if await ian.locator('.sign .hint').count() else (await ian.inner_text('.sign .act >> nth=-1')).replace('\n', ' '))
        # song list import with a real file
        await po.click('text=Song list'); await po.click('text=Import my songs'); await po.set_input_files('#file', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'samples', 'sample-virtualdj-database.xml')); await po.wait_for_selector('text=Check the import')
        print('import:', await po.inner_text('.head p'), '|', await po.inner_text('.chip.ok')); await po.screenshot(path=OUT + '/08-import.png')
        await po.click('text=Replace my song list'); await po.wait_for_selector('text=on tonight'); print('songs:', await po.inner_text('.head p')); await po.screenshot(path=OUT + '/09-songs.png')
        await rob.wait_for_selector('input[type=search]'); await rob.click('text=OK'); await rob.fill('input[type=search]', 'red red'); await rob.wait_for_selector('text=Sing it'); print('search:', (await rob.inner_text('.rows li >> nth=0')).replace('\n', ' | '))
        await rob.click('text=Sing it'); await rob.wait_for_selector('.toast.show'); await rob.screenshot(path=OUT + '/10-singer-search.png'); await po.click('text=Live desk'); await po.wait_for_selector('.req:has-text("Rob")'); print('rob chip:', await po.locator('.req:has-text("Rob") .chip').first.inner_text())
        for t, n in [('QR code', '11-qr'), ('Settings', '12-settings'), ('Plan and billing', '13-billing')]:
            await po.click('nav >> text=' + t); await po.wait_for_timeout(300); await po.screenshot(path=OUT + '/' + n + '.png')
            if t == 'QR code':
                print('qr modules:', await po.locator('.sheet svg path').count(), '| url on poster:', await po.inner_text('.sheet code'))
                await po.fill('#ph', 'Yer up next'); await po.fill('#pm', 'Karaoke every Friday from 8'); await po.fill('#pv', 'The Lantern & Lark'); await po.click('[aria-label="Colour #7BE0AD"]'); await po.click('.pick.three >> text=Table cards'); await po.wait_for_timeout(200)
                print('poster: cards', await po.locator('.sheet.lay-cards .pcard').count(), '| headline:', await po.inner_text('.pcard >> nth=0 >> h3'), '| venue:', await po.inner_text('.pcard >> nth=0 >> .who span'), '| ink:', await po.evaluate("getComputedStyle(document.querySelector('.pcard')).color"))
                await po.click('text=Save the design'); await po.wait_for_selector('.toast.show'); await po.screenshot(path=OUT + '/11b-poster-cards.png')
                await po.emulate_media(media='print'); await po.pdf(path=OUT + '/poster-cards.pdf', format='A4', print_background=True, prefer_css_page_size=True)
                await po.emulate_media(media='screen'); await po.click('.pick.three >> text=A4 poster'); await po.emulate_media(media='print'); await po.pdf(path=OUT + '/poster-a4.pdf', format='A4', print_background=True, prefer_css_page_size=True); await po.emulate_media(media='screen')
                await po.click('.pick.three >> text=Beer mats'); await po.wait_for_timeout(200); print('beer mats:', await po.locator('.sheet.lay-mats .pcard').count(), '| paid offer shown:', await po.locator('text=Have beer mats printed').count()); await po.screenshot(path=OUT + '/11c-poster-mats.png'); await po.emulate_media(media='print'); await po.pdf(path=OUT + '/poster-mats.pdf', format='A4', print_background=True, prefer_css_page_size=True); await po.emulate_media(media='screen'); await po.click('.pick.three >> text=Table cards'); await po.click('text=Save the design'); await po.wait_for_timeout(500)
                await po.reload(); await po.wait_for_selector('nav'); await po.click('nav >> text=QR code'); await po.wait_for_selector('.sheet'); print('after reload: layout', await po.get_attribute('.sheet', 'class'), '| headline:', await po.input_value('#ph'))
        await po.click('nav >> text=Live desk'); await po.click('text=End the night'); await po.click('text=Yes, end and clear the list'); await po.wait_for_selector('text=Open tonight'); await ian.wait_for_selector('text=not open yet')
        print('ended: ian sees', await ian.inner_text('.notice'))
        await tv.wait_for_selector('.tv-wait'); print('screen after the night:', await tv.inner_text('.tv-wait h1'))
        await po.click('nav >> text=Past nights'); await po.wait_for_selector('.nights .card'); print('past night:', (await po.inner_text('.nights .card >> nth=0')).replace('\n', ' ')[:230]); await po.screenshot(path=OUT + '/16-nights.png')
        await po.click('nav >> text=Trends'); await po.wait_for_selector('.kpis'); await po.wait_for_selector('.postpic img'); print('trends: singers', await po.inner_text('.kpi.hero b'), '| top song', await po.locator('.trend li b').first.inner_text(), '| chart columns', await po.locator('.vz-col').count(), '| overflowX', await po.evaluate('document.documentElement.scrollWidth > innerWidth')); await po.click('.pick >> text=The numbers'); await po.locator('#cap').filter(has_text='').first.wait_for();
        for _ in range(60):
            if 'took the mic' in await po.input_value('#cap'): break
            await po.wait_for_timeout(100)
        await po.wait_for_selector('.postpic img'); print('post caption:', (await po.input_value('#cap'))[:80]); await po.screenshot(path=OUT + '/17-trends.png', full_page=True)
        await po.click('nav >> text=Song list'); await po.wait_for_selector('text=Asked for, and you did not have it'); print('wanted:', (await po.inner_text('section:has-text("Asked for, and you did not have it") tbody')).replace('\n', ' ').replace('\t', ' ')[:90])
        await po.click('nav >> text=Settings'); await po.wait_for_selector('text=Who can sign in'); await po.click('.castcard >> nth=1'); await po.wait_for_selector('.caststory'); print('mascot picked:', await po.inner_text('.caststory h3'), '| cards', await po.locator('.castcard').count()); await po.screenshot(path=OUT + '/18-cast.png', full_page=True); await po.fill('#pe', 'barstaff@example.com'); await po.click('text=Add them'); await po.wait_for_selector('.set:has-text("barstaff@example.com")'); print('people:', await po.locator('section:has-text("Who can sign in") .set').count()); await po.screenshot(path=OUT + '/17-settings.png', full_page=True)
        # a staff login can run the desk, but not change who signs in or the billing
        stc = await b.new_context(viewport={'width': 1360, 'height': 900}); sp = await stc.new_page(); watch(sp, 'staff')
        await sp.goto(B + '/login'); await sp.fill('#em', 'barstaff@example.com'); await sp.click('button[type=submit]'); await sp.wait_for_selector('text=Check your email'); await sp.click('text=sign in'); await sp.wait_for_url('**/portal'); await sp.wait_for_selector('nav')
        await sp.click('nav >> text=Settings'); await sp.wait_for_selector('text=Only the account owner can add or remove people')
        print('staff login: add-person box', await sp.locator('#pe').count(), '| remove buttons', await sp.locator('section:has-text("Who can sign in") button:has-text("Remove")').count(), '| owner tag', await sp.locator('section:has-text("Who can sign in") .chip:has-text("Owner")').count())
        await sp.click('nav >> text=Plan and billing'); await sp.wait_for_selector('text=Only the account owner can change the plan'); await sp.screenshot(path=OUT + '/19-staff-billing.png'); await sp.click('nav >> text=Live desk'); print('staff login: desk opens', await sp.locator('h1:has-text("Live desk")').count())
        await po.click('nav >> text=Plan and billing'); await po.wait_for_selector('text=Get a free month'); print('refer:', (await po.inner_text('section:has-text("Get a free month") .set b')))
        for pg, nm in ((po, 'portal'), (ian, 'singer')): print(nm, 'overflowX', await pg.evaluate('document.documentElement.scrollWidth > innerWidth'))
        ph = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); await ph.add_cookies(await desk.cookies()); pm = await ph.new_page(); watch(pm, 'portal-phone')
        await pm.goto(B + '/portal'); await pm.wait_for_selector('text=Open tonight'); await pm.screenshot(path=OUT + '/14-portal-phone.png', full_page=True); print('portal phone overflowX', await pm.evaluate('document.documentElement.scrollWidth > innerWidth'))
        print('errors', errs); await b.close()
asyncio.run(main())
