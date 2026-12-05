"""A test page of the post's diagrams and charts alone (light, or dark forced): tools/figsheet.py index.html OUT.html [dark]"""
import re, sys
page = open(sys.argv[1]).read()
css = page[page.index('<style>') + 7: page.index('</style>')]
if len(sys.argv) > 3 and sys.argv[3] == 'dark':
    css = css.replace('@media (prefers-color-scheme: dark)', '@media all')
figs = re.findall(r'<figure class="(?:dia|chart)"[^>]*>.*?</figure>', page, re.S)
open(sys.argv[2], 'w').write('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;1,400&family=IBM+Plex+Mono:wght@400;500&display=swap"><style>' + css +
    '</style></head><body><div class="wrap"><main>' + '\n'.join(figs) + '</main></div></body></html>')
print(len(figs), 'figures')
