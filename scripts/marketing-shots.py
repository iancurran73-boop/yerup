# Takes the three real screens the marketing page shows: the live desk, a singer's phone and the pub screen.
# Run scripts/marketing-shots.sh, which starts a throwaway server first. Nothing here touches a real database.
import sys, os, io, asyncio, base64
import qrcode
from PIL import Image
from playwright.async_api import async_playwright
B, OUT = sys.argv[1], sys.argv[2]
HOSTTXT = B.split('//')[1]
FIX = "(h)=>{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(n.nodeValue.includes(h))n.nodeValue=n.nodeValue.split('http://'+h).join('yerup.co.uk').split(h).join('yerup.co.uk')}}"
def save(png, name, width):
    im = Image.open(io.BytesIO(png)).convert('RGB')
    if im.width > width: im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(os.path.join(OUT, name + '.webp'), 'WEBP', quality=84, method=6); print(name, im.size, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        desk = await b.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1.5); po = await desk.new_page()
        await po.goto(B + '/signup'); await po.fill('#nm', 'Karaoke with Kaz'); await po.fill('#hs', 'Kaz'); await po.fill('#tw', 'Newcastle'); await po.fill('#em', 'kaz@example.com')
        await po.click('button[type=submit]'); await po.wait_for_selector('text=Check your email'); await po.click('text=sign in'); await po.wait_for_url('**/portal'); await po.wait_for_selector('text=Open tonight')
        await po.click('text=Gigs'); await po.fill('#gv', 'The Lantern & Lark'); await po.fill('#gt', 'Newcastle'); await po.click('text=Add the gig'); await po.wait_for_selector('.gig')
        await po.click('text=Live desk'); await po.select_option('#gg', index=1); await po.fill('#fin', ''); await po.click('text=Open requests'); await po.wait_for_selector('text=Taking requests')
        async def singer():
            c = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); pg = await c.new_page(); await pg.goto(B + '/karaoke-with-kaz'); await pg.wait_for_selector('#st'); return pg
        async def ask(pg, name, title, artist):
            await pg.fill('#st', title); await pg.fill('#sa', artist); await pg.click('.ask button[type=submit]')
            if await pg.locator('#nm').count(): await pg.fill('#nm', name); await pg.click('.sheet button[type=submit]')
            await pg.wait_for_selector('.toast.show')
        phones = {}
        for name, title, artist, take in [('Dani', 'Valerie', 'Amy Winehouse', True), ('Priya', 'Dancing Queen', 'ABBA', True), ('Callum', 'Wonderwall', 'Oasis', True), ('Aisha', 'Rolling in the Deep', 'Adele', True), ('Gaz', 'Mr Brightside', 'The Killers', False), ('Sofia', 'Valerie', 'Amy Winehouse', False)]:
            phones[name] = await singer(); await ask(phones[name], name, title, artist)
            await po.wait_for_selector(f'.req:has-text("{name}")')
            if take: await po.click(f'.req:has-text("{name}") >> text=Accept'); await po.wait_for_timeout(350)
        await po.wait_for_selector('.req:has-text("Sofia") .chip.warn'); await po.wait_for_timeout(4200)
        await po.evaluate(FIX, HOSTTXT); save(await po.screenshot(), 'desk', 1920)
        cal = phones['Callum']; await cal.wait_for_selector('.flaps'); await cal.wait_for_timeout(4200); await cal.evaluate('window.scrollTo(0,0)')
        save(await cal.screenshot(), 'singer', 780)
        tvc = await b.new_context(viewport={'width': 1600, 'height': 900}); tv = await tvc.new_page(); await tv.goto(B + '/karaoke-with-kaz/screen'); await tv.wait_for_selector('.tv-now h1')
        q = qrcode.QRCode(border=0, box_size=12, error_correction=qrcode.constants.ERROR_CORRECT_M); q.add_data('https://yerup.co.uk'); q.make(fit=True)
        buf = io.BytesIO(); q.make_image(fill_color='#15130F', back_color='white').save(buf, 'PNG')
        await tv.evaluate("(src)=>{const s=document.querySelector('.tv-qr svg');const i=new Image();i.src=src;i.style.width='100%';i.style.display='block';i.style.imageRendering='pixelated';s.replaceWith(i)}", 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode())
        await tv.evaluate(FIX, HOSTTXT); await tv.evaluate("()=>{document.querySelectorAll('.tv-qr *').forEach(e=>{if(e.children.length===0&&/yerup\\.co\\.uk\\//.test(e.textContent))e.textContent='yerup.co.uk'})}")
        await tv.evaluate("()=>{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){n.nodeValue=n.nodeValue.replace('yerup.co.uk/karaoke-with-kaz','yerup.co.uk')}}")
        await tv.wait_for_timeout(500); save(await tv.screenshot(), 'screen', 1600)
        await b.close()
asyncio.run(main())
