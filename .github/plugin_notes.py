"""Mirror a published GitHub release into the README and changelog."""
import json, pathlib, sys, hashlib
def update(version, summary, link, latest=True):
    version=' '.join(version.split())
    key=hashlib.sha256(version.encode()).hexdigest()[:20]
    for filename, mark in [('README.md','plugin-news'),('CHANGELOG.md','plugin-release-'+key)]:
        if filename=='README.md' and not latest: continue
        path=pathlib.Path(filename)
        old=path.read_text() if path.exists() else '# Changelog\n'
        start,end='<!-- '+mark+' -->','<!-- /'+mark+' -->'
        if start in old:
            left,rest=old.split(start,1)
            _,right=rest.split(end,1)
        elif filename=='CHANGELOG.md':
            left='# Changelog\n\n'
            right='\n\n'+old.removeprefix('# Changelog').lstrip()
        else: left,right='', '\n\n'+old
        if filename=='README.md':
            body="## What’s new in "+version+"\n\n"+summary.split('\n\n')[0][:500]+"\n\n[Changelog](CHANGELOG.md) · [Release details]("+link+") · [Setup and update notes](RELEASE_NOTES.md)"
        else: body='## '+version+'\n\n'+summary+'\n\n[Release details]('+link+')'
        new=left+start+'\n'+body+'\n'+end+right
        if new!=old:path.write_text(new)
if __name__=='__main__':
    release=json.load(sys.stdin)
    if release.get('draft'):sys.exit()
    notes=(release.get('body') or '').strip().replace('<!--','&lt;!--')
    update(release['tag_name'],notes or release['name'] or 'See the published release for details.',release['html_url'],release['tag_name']==sys.argv[1])
