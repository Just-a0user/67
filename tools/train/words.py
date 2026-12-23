import sys,re
from wordfreq import top_n_list
de=[w for w in top_n_list('de',30000) if re.fullmatch('[a-zäöüß]{2,20}',w)]; en=[w for w in top_n_list('en',14000) if re.fullmatch("[a-z]{2,16}",w)]
bad=lambda w: len(w)==2 and w not in set('am an da du er es im in ja ob so um wo zu ab wir as at be by do go he hi if is it me my no of on or to up us we eu ok tv'.split())
seen=set(); out=[]
for i in range(30000):
    for l in (de,en):
        if i<len(l) and l[i] not in seen and not bad(l[i]) and not re.search(r'(.)\1\1',l[i]): seen.add(l[i]); out.append(l[i])
for w in ['a','i']: out.append(w)
open(sys.argv[1],'w').write('\n'.join(out)+'\n'); print(len(out),len('\n'.join(out).encode()))
