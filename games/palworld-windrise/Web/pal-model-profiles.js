// Hand-authored silhouette studies against the public Paldeck portraits.
// These are procedural web reconstructions, not extracted game meshes or skeletons.
import { PAL_CATALOG, PAL_BY_ID } from './pal-catalog.js';

// id | anatomical family | body / underside / identifying accent / dark | anatomy
// Elemental variants inherit anatomy, then use their separately observed palette.
const BASE_STUDIES = `
wool|legacy|fff5e8,796269,eab557,47383e|legacy=wool
cat|legacy|f48c99,ffdfa6,4aafd7,6b3b58|legacy=cat
sprout|legacy|f1efbf,f6f1cf,568d3b,e64b32|legacy=sprout
water|legacy|217bc9,fff6e2,f7c740,173d72|legacy=water
fox|legacy|f18725,ffd66a,ffb526,4d3027|legacy=fox
dragon|legacy|8bd8f3,f6faf3,3873af,244770|legacy=dragon
chikipi|roundbird|fff0c2,fff8dc,e54626,453f3c|face=beak crest=comb wings=flipper tail=fan bulk=1.04
fuack|duck|3ca8e6,f8edc8,f5bd35,194d8b|face=duck crest=tuft ears=fin prop=beads tail=paddle head=1.12
vixy|canine|e8c26b,fff4d6,98c867,493b30|ears=fox tail=fox mane=fur face=canine head=1.07 leg=.62
celaray|ray|7fc9df,f1f2d6,edcb3e,2f6ca7|ears=fin wings=ray tail=stinger pattern=cheek face=flat float
cremis|rodent|fff3cf,fff9e6,d9be98,68503e|ears=fox mane=cloud tail=plush prop=ruff bulk=1.16 head=.92
croajiro|frog|75a43c,f8e386,afce59,394e32|face=frog prop=belt eyes=sleepy bulk=1.15
herbil|rodent|b48d55,fff3c7,83b85a,4a3430|ears=round crest=leaf mane=fur tail=bushy prop=collar bulk=1.02
teafant|elephant|f0dfa9,fff3ca,65d1eb,557c8d|ears=fan crest=water face=trunk tail=thin bulk=.72 leg=.45
gumoss|slime|d8ad64,e9c788,6c4327,4f3022|face=tongue prop=acorn crest=leaf bulk=.92
pupperai|canine|b36d38,fff1d1,644a3c,422c25|ears=fox crest=tuft mane=fur tail=curled face=canine prop=collar leg=.66
clovee|round|edecd0,fff7e0,719b45,414a36|crest=clover ears=leaf tail=leaf face=flat bulk=.9
jolthog|hedgehog|efe3d5,fff4df,f9db31,4e4b52|ears=round crest=spikes tail=short face=flat bulk=.86
depresso|biped|496783,7495ac,5b437e,243b56|ears=bat crest=horn tail=thin eyes=sleepy face=flat prop=collar leg=.37 head=1.16
penking|penguin|2f77af,f7f6ee,eac657,20375a|face=duck prop=naval,beard wings=flipper tail=fan bulk=1.2
hoocrates|owl|3e4650,95b0b1,e1c551,202b35|face=owl ears=tuft prop=hat,beard wings=feather pattern=chevron bulk=1.08
melpaca|llama|fff2de,f7d8df,e78caa,4f3d43|ears=rabbit neck=1.45 tail=plush mane=cloud face=dot faceTint=e78caa leg=.83
kingpaca|llama|f3d49c,fff2c8,dca738,674b2b|ears=small neck=1.02 prop=crown mane=cloud tail=plush bulk=1.62 leg=.55
daedream|ghost|80549b,ab6bc0,ec6ab8,3d304f|face=angry prop=nebula,collar ears=fin tail=wisp float head=1.25
tanzee|monkey|7aba4d,f8edb3,38b597,3d6345|ears=round crest=leaf tail=curled face=cute leg=.65
nox|canine|b2b4e5,dae4ff,a39ad9,56517c|ears=rabbit tail=fox mane=fur face=canine prop=gem leg=.59
flambelle|ghost|f29b3c,fff1c5,fbd147,b94429|crest=flame ears=drop face=cute tail=wisp prop=skirt float bulk=.82
rooby|hoof|cd482c,ffc66e,f99e26,73311e|ears=long crest=flame tail=flame face=long pattern=spots leg=.84 neck=.9
mau|feline|394e55,c4ad67,dfc67b,26323d|ears=cat tail=cat face=cat prop=goldcollar,gem pattern=bands head=.91 leg=.51
rushoar|boar|9e724d,e3c29b,bf965c,543b32|ears=small crest=bristle horns=tusk tail=curled pattern=zigzag face=snout bulk=1.22 leg=.52
killamari|squid|b0a6cf,d9cbe8,72678d,44405d|prop=cap face=cute float tentacles=6 head=1.15
fuddler|mole|ba7e40,f7d978,eee2c4,594232|ears=rabbit face=cute prop=ruff claws=long tail=short bulk=.88
eikthyrdeer|hoof|a796b2,f2ebcb,795bc2,3f386b|horns=antler ears=leaf mane=fur tail=short face=long leg=1.08 neck=1.25
direhowl|canine|767a81,e7e9e0,453f43,262d3d|ears=fox mane=fur tail=wolf face=canine pattern=spine leg=.77 length=1.13
caprity|goat|a6c56b,f0f1ca,d74853,4c7447|ears=drop horns=ram prop=bush,berries tail=leaf face=long leg=.59 bulk=1.35
swee|puff|eee8d2,fff6e6,a6b8c8,566778|ears=small face=dot tail=plush bulk=.81
sweepa|puff|eee8d2,fff8e7,a7b8c8,63727e|ears=small face=dot prop=mustache tail=plush bulk=1.25
turtacle|turtle|84b8d7,f4e7bb,2e83c2,213f65|prop=helmet crest=fin face=angry tail=short shell=helmet head=.77
hangyu|kite|ebc7a3,ffead0,eaa391,875541|ears=long arms=long crest=loop face=flat float tail=short
woolipop|llama|f6b7c3,ffe7bb,e695ac,73424c|ears=drop mane=cloud prop=swirl tail=curled leg=.48 neck=.85 bulk=1.23
mozzarina|cow|f6eee1,fff6e9,775c47,333032|ears=leaf horns=short pattern=patches face=snout tail=thin bulk=1.34 leg=.59
azurobe|serpent|55b8d1,d8f3ea,356bb8,24467c|crest=ribbon horns=small tail=fin prop=ribbon face=long length=1.25
sparkit|biped|f5d350,fff2ce,322f38,262d3d|ears=cat tail=lightning pattern=stripes face=cat crest=bolt head=1.1 leg=.42
kelpsea|seal|5fc2e3,f9e8ac,368eb5,265b88|ears=fin tail=fin crest=fin face=cute bulk=.83
ribbuny|rabbit|f8dae8,fff7ee,e88fab,995c82|ears=rabbit tail=plush prop=bow face=cute leg=.5
jelliette|jellyfish|d0e5e7,f3f6ef,71d1d8,4e9da9|prop=bell,ribbon face=cute tentacles=8 float head=1.12
jellroy|jellyfish|bde5ed,effaff,62c9df,547f95|prop=bell,beard face=sleepy tentacles=6 float head=.92
amione|jellyfish|eee7d9,fff6e6,93c4d1,927967|prop=flower,ribbon tentacles=8 float face=flat bulk=1.13
gloopie|ghost|453e58,ccc9dc,9064c6,282239|ears=short prop=longhair tail=curled float eyes=sleepy face=flat
galeclaw|bird|ae8b69,fff5de,41858c,4b3a33|crest=feather face=beak wings=feather tail=fan pattern=chevron leg=.57
wispaw|floatingcat|454a71,8070a0,55c8c1,222941|ears=cat crest=flame tail=wisp face=cat prop=ruff float
nitewing|raptor|74716c,fff0cc,df8a62,393a40|crest=feather face=beak wings=feather tail=fan prop=ruff leg=.73
tombat|bat|626375,e7ddd4,e26349,313442|ears=bat wings=bat tail=spade face=cat prop=scarf float
tocotoco|bird|76b93e,ffe468,e35654,33734a|crest=fan face=toucan wings=feather tail=fan pattern=bands leg=.48 head=1.08
univolt|horse|6f8c8e,d6e4d2,f1d54c,304a53|horns=single ears=long mane=bolt tail=lightning face=long pattern=lightning leg=.93
gobfin|biped|398ab7,e4e5c8,e4c478,315267|face=shark ears=fin crest=fin tail=shark prop=ruff claws=short bulk=1.1 leg=.47
loupmoon|biped|45465b,e0e5dd,c78a91,262b41|ears=bat tail=thin horns=crescent face=canine claws=long bulk=.83 leg=.7
cawgnito|bird|3b3a3e,e3ded0,c65559,20272f|face=plague prop=hat,ruff wings=flipper tail=fan leg=.93 neck=1.16
arsox|goat|a44f31,f6d5a2,e8a052,503e33|horns=ram ears=leaf mane=flame tail=flame face=long bulk=1.2 leg=.72
muffly|puff|c0d0da,eff4f1,738c9f,40556c|mane=cloud face=dot tail=plush bulk=.99
bristla|plant|75a856,eff3b6,d74351,396f45|prop=rose,leafskirt ears=leaf face=angry head=1.08
cinnamoth|butterfly|f4d693,fff0cd,eb9869,66b89c|ears=antenna wings=butterfly face=cute prop=ruff float bulk=.84
puffolt|puff|e5c649,f2de6e,706737,3b454b|face=toothy prop=fleece ears=short tail=short bulk=1.07
elphidran|dragon|54bfcc,f6ecc0,2aa9bc,327d94|ears=long horns=small wings=dragon tail=dragon face=cute neck=1.16 bulk=.88
vanwyrm|wyvern|454d54,b7b4a5,c1684e,29303a|horns=long wings=bat tail=dragon face=long crest=spikes neck=.9
felbat|bat|d4d3db,e8e8e4,977eaa,302f48|horns=curved wings=bat prop=collar tail=spade face=mask float bulk=.92
vaelet|plant|579b54,d7e6c6,9cbb55,374b43|prop=leafhat,ruff ears=leaf tail=leaf face=cat head=.84
beegarde|bee|f4d479,f8efc9,e9a245,302e3e|wings=insect horns=antenna prop=spear face=bug pattern=stripes
elizabee|bee|e9c57f,fff1d2,d89645,342a36|wings=insect horns=antenna prop=crown,spear,skirt face=bug pattern=stripes height=1.24
lovander|humanoid|ec91b1,f7d5df,e2a5ce,963d6d|ears=long crest=tuft tail=heart face=long prop=heart,ruff leg=.95 bulk=.77
grintale|feline|877590,f7e0ab,d2aa55,41384e|ears=cat tail=cat face=grin pattern=chevron bulk=1.65 leg=.4
tarantriss|spider|bb86ca,f2b7d7,8f65aa,4c345c|ears=leaf face=angry prop=gem tail=stinger legs=8 bulk=.92
polapup|seal|e1e8ec,faf3dc,81bfd4,58758e|face=tongue horns=small tail=fin prop=ruff bulk=1.11
leezpunk|biped|4e4268,c0a57b,e2b34a,2a2a44|prop=hood crest=hood tail=lizard face=long pattern=bands leg=.6
gorirat|ape|68605a,e4dac3,ca9a75,322f33|ears=round crest=spikes mane=fur face=angry arms=long tail=short leg=.47 bulk=1.15
surfent|serpent|45b8c9,e9e5c8,69cddd,316c8f|horns=small crest=fin tail=fin face=long length=1.12
robinquill|humanoid|67814c,d9d4ac,d25b52,394b39|crest=feather prop=ruff,leafcape,bow wings=leaf face=beak leg=.88 bulk=.82
flopie|rabbit|f4abc1,fff4d9,e6ae59,98657c|ears=rabbit prop=flower,collar tail=plush face=cute float bulk=.82
wixen|mage|cc6143,f3dfc3,ed9b52,733849|ears=fox prop=witch,robe tail=fox face=canine leg=.74 bulk=.83
katress|mage|77538b,c7b7d8,ab77b8,3f314e|ears=cat prop=witch,longhair,robe tail=cat face=cat bulk=.92
helzephyr|raptor|383f4e,677c86,63e8ee,202632|crest=flame wings=feather tail=fan face=beak pattern=glow float
elgrove|giant|749a50,c3d49a,8c7052,354d33|horns=antler mane=leaves tail=leaf prop=leafcape,beard face=angry bulk=1.16
lunaris|humanoid|dadce6,eeeced,5ac6cb,4b5775|ears=cat tail=cat face=cat prop=gem,scarf bulk=.73 leg=.86
fenglope|hoof|779dcc,d9e7e7,ede4c4,3f5b89|horns=curved ears=long mane=cloud tail=cloud face=long leg=1.1 neck=1.17
dinossom|kaiju|91b259,e8e7b2,e89a9b,526b3a|prop=flower ears=leaf tail=dragon face=long neck=1.15 bulk=1.06
bushi|humanoid|7a6951,ded8c4,d57b45,293844|prop=samurai,robe,sword ears=small face=mask bulk=.82 leg=.87
munchill|round|58b4d4,edf3e7,e5d363,3c7e9e|ears=fin face=toothy tail=fin wings=flipper bulk=1.35
mammorest|mammoth|8b7257,d1b590,4e8c45,454d39|prop=leafcape horns=tusk ears=fan tail=thin face=trunk bulk=1.15
finsider|shark|e2c94b,f4e8c1,e8c95b,343c4b|crest=fin face=toothy tail=shark wings=fin bulk=1.22
petallia|plant|8ebe70,f2f4e2,e69cb7,416e4c|prop=flowers,leafskirt ears=drop face=cute tail=leaf bulk=.89
leafan|rodent|bccda0,e0e8ce,83a651,465a4f|ears=leaf face=angry tail=leaf prop=collar bulk=.91
incineram|humanoid|54454d,e2dfc9,c6533b,2b2931|horns=long ears=leaf mane=fur tail=spade face=canine claws=long bulk=1.12 leg=.84
dazzi|ghost|c3b7db,eae4f4,8c74ba,4c4367|horns=single prop=cloud,longhair face=toothy tail=wisp float bulk=.75
pyrin|horse|6b6486,f5c976,f29d3e,303652|ears=long horns=curved mane=flame tail=flame face=long leg=1.1 length=1.12
relaxaurus|kaiju|6cc7d5,f0e8b8,499ba9,48778a|crest=small tail=dragon face=dot neck=1.28 bulk=1.26
foxcicle|canine|e8edf1,f8f8ef,91bce2,48719b|ears=fin crest=tuft tail=triple mane=fur face=canine leg=.77
beakon|raptor|e2c25a,f5ead3,48565f,282f39|crest=bolt wings=feather tail=fan face=beak pattern=lightning leg=.83
ghangler|shark|91a1a0,e3e1cf,746e9f,333d47|horns=antenna face=toothy tail=shark wings=fin prop=lure length=1.07
rayhound|canine|8a8279,dacfaa,dfc44c,3c3a40|ears=long horns=bolt tail=lightning face=canine pattern=lightning leg=.83 length=1.05
menasting|scorpion|4c4c5b,827187,81cde8,252d3d|horns=long tail=scorpion claws=large prop=armor pattern=glow bulk=1.27
needoll|cactus|8bab4f,e4d89d,d16a71,435337|ears=leaf prop=berries,stitches face=mask tail=short bulk=.95
reindrix|hoof|9ac8d8,f2ead5,59cce9,3b7897|horns=iceantler ears=leaf tail=short mane=fur face=long leg=.99 neck=1.06
mossanda|giant|92b659,e4e8cb,759949,3f4844|ears=round crest=leaf prop=bamboo face=panda tail=plush bulk=1.2 leg=.52
ragnahawk|raptor|bc4535,e5a16a,f29e38,333840|crest=flame wings=feather tail=flame face=beak leg=.85
moldron|kaiju|79747a,c9beb5,df6a45,403f48|crest=spikes horns=blade tail=dragon prop=volcano face=long neck=1.12 bulk=1.1
palumba|ostrich|96a64e,efdf82,e58f59,50653e|crest=leaf wings=leaf tail=leaf face=duck prop=leafcape leg=1.12 neck=1.15
digtoise|turtle|c17835,eed3a3,515462,393742|shell=spikes horns=blade face=snout tail=short claws=long bulk=1.29
broncherry|sauropod|8eb26b,f0e2ab,d9949a,4b6d47|ears=drop prop=flower tail=dragon face=long neck=1.36 bulk=1.25
dumud|fish|b4a48b,e1cfaa,967b4f,4d5148|face=toothy crest=fin tail=fin wings=fin bulk=1.35
braloha|sauropod|aab45e,f1ddab,d8965d,587a43|crest=palm prop=leafcape tail=dragon face=long neck=1.52 bulk=1.06
kitsun|canine|e4e8e5,f9efda,66c5e7,41465b|ears=fox mane=halo tail=triple face=mask pattern=chevron leg=.93
blazehowl|lion|9f7145,dcab6b,ffc145,3c3d49|ears=round horns=long mane=flame tail=flame face=canine leg=.87 bulk=1.22
warsect|beetle|4d5546,918e6e,c5b580,292d32|horns=beetle prop=armor wings=shell face=mask claws=short bulk=1.32
frostplume|ostrich|e7edf1,f8f6e4,8ac7e2,4b7f9e|crest=icefan wings=feather tail=fan face=beak leg=1.2 neck=1.35
majex|biped|c9ac9c,f0dcc8,7f4d84,4c3c54|ears=cat crest=flame prop=collar tail=cat face=cat head=.95 leg=.64
sibelyx|mage|d5e1e6,f0f5ed,7db7cc,4e8396|prop=widehat,robe ears=drop face=flat bulk=.95 head=.95
maraith|ghost|5c536b,cecbd2,71e1e6,302e43|ears=bat face=cyclops tail=wisp wings=bat float prop=flame
shroomer|sauropod|8cb48b,e3e4ba,cd7c71,45694d|prop=mushroom face=dot tail=short neck=.93 bulk=1.08 leg=.5
icelyn|mage|bdd9e4,f4f7ee,6193b4,375873|prop=witch,longhair,robe face=flat ears=drop bulk=.85
gildra|humanoid|3d514e,d7ba6b,e5b853,293b3e|horns=blade prop=armor,gem face=mask tail=blade leg=.85 bulk=.86
jormuntide|serpent|27668d,d1e3d8,d6bb59,173952|horns=long crest=fin wings=fin tail=fin face=long prop=ruff length=1.55 bulk=1.3
suzaku|phoenix|c1453e,ef9d72,e2b45c,5d3444|horns=long wings=feather tail=ribbons face=beak crest=feather float length=1.2
dazemu|ostrich|d4bc81,f5e6b8,c87353,576443|crest=fan wings=feather tail=fan face=beak leg=1.35 neck=1.11
quivern|dragon|dfeaf0,f6f8ed,a5cee2,5686a2|ears=long horns=small wings=feather tail=dragon mane=fur face=cute bulk=1.22 neck=.95
lullu|plant|f3c5aa,f8eddd,e29196,7d985c|prop=chef,leafskirt,collar face=cute ears=drop bulk=.82
kikit|armadillo|dfb98b,f0d5ae,b57e4e,765a45|ears=small shell=bands tail=armored face=long leg=.45 bulk=.82
yakumo|canine|9ea99f,e3d0a8,c79471,465779|ears=fox horns=small mane=cloud tail=curled face=canine prop=mask leg=.78
skutlass|fish|3c5270,e3e9dd,9ea6b5,232d40|horns=blade crest=blade wings=fin tail=shark face=shark length=1.18
reptyro|turtle|6f635e,c4ada0,dd714c,393743|horns=blade shell=volcano tail=dragon face=long bulk=1.4
starryon|horse|5b779b,c1d8df,8fb2d5,343c55|horns=long ears=long mane=ribbon tail=cloud face=long pattern=stars leg=1.16
pierdon|wyvern|8e6c53,c8ab7c,7a6752,423a36|horns=blade crest=rock wings=rock tail=blade face=long bulk=1.16
cryolinx|giant|74b9da,e5f2ec,aed4df,3f7498|ears=long horns=blade mane=spikes tail=cat face=cat claws=long leg=.76 bulk=.88
snugloo|puff|e7e4da,fff9eb,92b8c8,545e6a|ears=cat crest=swirl prop=beard face=toothy tail=plush bulk=1.18
wumpo|giant|d8e2e5,f0efe4,81b4bd,303f4d|ears=cat mane=fur prop=bamboo,beard tail=plush face=mask bulk=1.55 leg=.45
sootseer|ghost|554b64,d3cfc2,a58ed7,292735|ears=long face=skull crest=flame tail=wisp float
carnibora|plant|83a96a,e7e8c9,d88682,3e6547|prop=bud,leafskirt face=cute tail=leaf ears=leaf bulk=.86
blazamut|giant|756451,c0a274,d9833a,443c37|horns=rock crest=spikes mane=rock prop=armor pattern=lava face=angry claws=long bulk=1.5
dualith|monolith|77837b,a8b7ae,67d9b8,3a4b48|prop=gem face=mask float arms=block height=1.2
anubis|humanoid|b49e6b,d5c285,4b8291,343b45|ears=jackal tail=cat face=long headColor=343b45 muzzleColor=c8b581 prop=headdress,skirt,collar pattern=bands bulk=.83 leg=.94
sekhmet|humanoid|d6b458,f3d685,5772b0,303a55|ears=cat face=cat prop=headdress,skirt,collar tail=cat bulk=.79 leg=.96
prixter|scorpion|8b628f,b49db5,bc8cba,44374d|horns=blade tail=scorpion claws=large face=angry prop=armor bulk=1.04
tetroise|turtle|87795a,cfc2a3,c6a85f,473f34|shell=plates horns=small tail=armored face=angry bulk=1.38
nyafia|humanoid|aeb0c1,e4dae5,e487b1,55526b|ears=cat prop=longhair,scythe tail=cat face=cat bulk=.77 leg=.95
mimog|chest|5f6c5a,e9c46d,62d8d8,1b343c|ears=cat face=tongue prop=goldframe bulk=1.02
xenovader|beetle|766585,bbb2c5,a68fb2,3c3649|crest=shell wings=shell tail=short face=mask bulk=1.14
xenogard|dragon|94979c,d5d7d5,dcded4,484c58|horns=blade wings=armor tail=blade face=long mane=spikes neck=1.1
prunelia|plant|b39bc9,e7dce7,829b5c,615078|prop=flower,leafskirt ears=drop tail=leaf face=cute bulk=.95
nitemary|ghost|5d6c80,d5e3e8,74d8dd,2f3344|ears=rabbit prop=swirl,ruff tail=wisp face=flat float
smokie|canine|6a737b,bbb9b0,df777b,323d49|ears=fox crest=tuft tail=smoke face=canine pattern=mask leg=.68
omascul|ghost|3d3142,f2d4e4,d66781,231f30|face=heart prop=longhair tail=wisp float head=1.25
whalaska|whale|94c6d9,f2f2e9,aedbe6,507f9e|crest=crystal face=toothy wings=fin tail=fin bulk=1.45
verdash|humanoid|9ebd66,e7dfa5,69a04b,457544|ears=rabbit crest=leaf tail=plush face=cat prop=ruff,leafskirt leg=.93 bulk=.83
splatterina|humanoid|9a3d53,dccbd0,d46c81,3b303e|ears=long prop=longhair,scythe,skirt face=angry tail=blade bulk=.72 leg=1.03
gildane|lion|ddd4af,f9ecc8,d8b651,8c845e|horns=long ears=long mane=fur tail=plume face=long leg=.95 bulk=1.15
dogen|humanoid|8d7968,e6dfc6,c2574b,3f3d3d|ears=round prop=strawhat,scarf face=long tail=curled bulk=.85 leg=.91
bulldosu|ape|997b59,c6a37c,bc9d5c,544335|ears=round mane=rock prop=armor face=snout arms=long bulk=1.45 leg=.46
celesdir|hoof|d9dbe0,f1eee3,b2a2d3,72738e|horns=curved ears=long mane=ribbon tail=plume face=long prop=gem leg=1.17 neck=1.15
astegon|dragon|474652,90849a,a879bd,272b36|horns=long wings=bat tail=dragon face=long prop=armor crest=spikes neck=.95 bulk=1.22
knocklem|golem|657a7b,b7baa6,c8a761,35474e|horns=blade prop=armor,gem face=mask arms=block bulk=1.38
silvegis|horse|dce9ed,f4f5eb,80dae9,314955|horns=blade ears=long mane=spikes tail=ribbon face=long prop=gem leg=1.1
azurmane|canine|5a78b9,a9c7e2,e0c86b,2b3f64|ears=long horns=blade mane=bolt tail=lightning face=long pattern=lightning leg=.95
valentail|canine|f1b6c6,fff0e4,e47f9e,886476|ears=fox tail=heart mane=fur face=cat prop=gem,ruff leg=.66
snock|snail|75669f,dcb859,7895b5,3d405b|ears=antenna shell=spiral face=flat tail=slug pattern=glow bulk=1.18
souffline|plant|9ca777,d4deb0,8a9c60,586847|ears=leaf prop=flower,leafskirt face=flat tail=leaf bulk=.85
lapiron|rabbit|b5a58c,ddd4bd,a34e4b,665544|ears=long mane=spikes tail=plush face=angry prop=mask leg=.67 bulk=1.07
hoodle|ghost|645a82,dad3e5,79e1d9,2d3446|prop=hood ears=cat face=mask tail=wisp float bulk=.87
slowatt|seal|dbc957,f2e5a3,eeda5b,777343|crest=bolt face=sleepy tail=lightning wings=flipper bulk=1.28
bakemi|ghost|b9c9d8,e9e6d6,606499,354463|horns=small prop=longhair face=toothy tail=wisp float bulk=.95
solmora|seal|7dabcc,e8edf0,adc3d3,4d7694|crest=cloud prop=mustache face=dot tail=fin wings=flipper bulk=1.16
lapure|rabbit|c9e3e8,fff6ed,87bfd0,5b8198|ears=rabbit prop=flower,longhair tail=plush face=flat leg=.73 bulk=.87
eidrolon|dragon|475359,e2e8de,699b9c,272e37|horns=long ears=long tail=dragon face=long wings=fin mane=spikes bulk=.83 neck=1.12
dynamoff|rodent|4e4e55,e3dcc4,d3b966,292d3b|ears=long prop=helmet,ruff tail=lightning face=mask bulk=1.08
tropicaw|ostrich|9fb75c,e7e2bd,db7775,567141|crest=fan wings=feather tail=fan face=beak leg=1.25 neck=1.23
flaracle|feline|504c51,e7ddcd,d9a451,2d303b|ears=cat prop=mask crest=bolt tail=flame face=cat leg=.56 bulk=.95
ophydia|serpent|e1aac8,f9e5e2,e7c770,956591|crest=petals horns=small prop=crown tail=petal face=long length=1.31
dupin|rodent|d7d5cf,eee8d9,554c61,3a3545|ears=long tail=striped face=cat prop=ruff pattern=bands leg=.61 bulk=.99
roujay|humanoid|4b4249,e0ddd1,ba5c53,2b2b35|ears=long crest=tuft prop=coat tail=blade face=long bulk=.86 leg=.99
venusa|octopus|8bafc0,d6e3e8,bd6f74,455f7b|ears=fin prop=cap face=flat tentacles=8 float bulk=1.2
mycora|plant|b0ae80,ede3b6,ce8a8d,6d6b51|prop=mushroom,skirt ears=drop face=cute tail=leaf bulk=.84
loomen|eel|49455d,938fa7,c985a8,28283c|crest=ribbon ears=fin face=long tail=fin length=1.6 float
wistella|mage|a498b5,e6e0e7,d5cb75,6a637a|prop=widehat,star,robe face=flat ears=drop bulk=.93
solenne|humanoid|ddd3d9,f5e9e4,9a8399,4c3a53|ears=long prop=longhair,skirt face=cat tail=cat bulk=.74 leg=.93
renjishi|lion|e8d3c5,f3e1cc,c3655e,57444c|ears=round mane=fur prop=longhair face=angry tail=plume leg=.89 bulk=1.28
aegidron|wyvern|746c63,c9b89f,a88e77,363d40|horns=blade wings=armor tail=blade prop=armor face=long bulk=1.2
grizzbolt|giant|e3bf48,f1d67b,3a3e48,292c37|ears=long face=grin claws=short pattern=lightning tail=lightning bulk=1.33 leg=.52
lyleen|plant|95b893,e4e5ba,dd9876,39684e|prop=flowers,leafskirt ears=leaf face=cute tail=leaf height=1.22 bulk=.9
orserk|humanoid|444b4c,dcd6b4,e3bd55,252e34|horns=bolt ears=long tail=dragon face=long prop=armor pattern=lightning bulk=.85 leg=1.0
faleris|phoenix|4b5550,d7d7b7,d67c4d,28383b|horns=blade crest=feather wings=feather tail=ribbons face=beak pattern=chevron
shadowbeak|gryphon|353f4c,878e97,708ea6,202933|horns=blade wings=feather tail=fan face=beak prop=halo mane=spikes bulk=1.22
selyne|humanoid|9ca7be,dfe1df,dfcc72,454b69|ears=none prop=moon,robe face=cat iris=c97991 tail=ribbon float bulk=.79
bastigor|giant|79afcb,d9ece7,bea580,3a6483|horns=ram ears=round mane=fur prop=beard,axe face=angry bulk=1.3
shaolong|serpent|426e82,d5dfd5,d2b78c,253f50|horns=long prop=whiskers crest=fin tail=fin face=long length=1.48
silvance|dragon|c7b5ce,e7d6e0,b48bc2,776388|ears=long horns=blade wings=blade tail=blade face=long neck=1.07 bulk=.94
dandilord|jellyfish|9184b4,c8dcea,7faebd,3f4c66|prop=bell,crown tentacles=6 face=none float bulk=1.25
bellanoir|humanoid|a4badb,dee6ec,6b9fd0,343f59|ears=none prop=longhair,robe,ribbon face=flat iris=c86987 tail=ribbons float bulk=.72
xenolord|dragon|4c5b5b,b4c9c1,7d947d,263b3e|horns=blade wings=armor tail=blade face=long crest=spikes length=1.36 bulk=1.23
hartalis|hoof|d7e9de,f3f6df,bec891,6f956f|horns=antler ears=long mane=ribbon tail=plume face=long prop=gem leg=1.27 neck=1.26
paladius|centaur|4c6780,dde0d5,d0ba75,293c50|horns=single prop=armor,spear,shield face=mask leg=.93 bulk=1.1
necromus|centaur|49444b,bab5b4,ab6456,252b32|horns=blade prop=armor,spear face=mask leg=.99 bulk=1.08
frostallion|horse|d6e5ed,f1f6ef,a5c0e1,637fa5|horns=crystal wings=feather mane=cloud tail=cloud face=long leg=1.2
neptilius|serpent|dae6eb,f3f5e9,ccb574,4b7184|horns=long ears=fin prop=whiskers wings=fin tail=fin face=long length=1.7
jetragon|jetdragon|81bdc8,e5e9dd,ba99d8,3a555d|horns=blade wings=jet tail=dragon prop=jets face=long bulk=1.06 length=1.24
panthalus|ray|62b5b5,e8ecd6,c3aa76,397476|horns=antler wings=ray tail=fin face=cute float bulk=1.15
astralym|dragon|b8c9c5,e5eee5,66b6bf,283f47|horns=long wings=blade tail=dragon prop=halo,gem face=long neck=1.18 bulk=.9
green-slime|slime|56cd1d,84e832,74e027,338e22|face=none prop=glint bulk=.82
blue-slime|slime|0871f4,2f9eff,65b9ff,154fb3|face=none prop=glint bulk=.86
red-slime|slime|ee2534,ff5b5a,ff9184,ab2031|face=none prop=glint bulk=.9
purple-slime|slime|9200f0,b747f7,db83ff,6208a6|face=none prop=glint bulk=.85
illuminant-slime|slime|e127ec,fc79ee,ffbaf8,8a3cb9|face=none prop=glint glow bulk=.92
rainbow-slime|slime|9cd3cd,d3c8e6,92c4ea,7d8bc1|face=none prop=glint rainbow bulk=1.09
enchanted-sword|sword|7c87e4,eee6ae,d8ae3f,6c4ca7|float prop=gem
cave-bat|bat|489bd3,75b9ec,92d1ed,245992|ears=bat wings=bat face=whiteeyes tail=short float bulk=.74
illuminant-bat|bat|a345d0,dc8df0,e8b8fa,5f3487|ears=bat wings=bat face=whiteeyes tail=short float glow bulk=.76
eye-of-cthulhu|eye|f4e8e6,e7d6ce,548dd4,32606b|face=eye prop=veins float bulk=1.3
demon-eye|eye|eee3de,e3c9be,648fc8,315f6b|face=eye prop=veins float bulk=.86
`;

const VARIANT_STUDIES = `
fuack-ignis|ec7a98,ffe6bc,eabd55,8c416f
celaray-lux|f4da82,f8f3dc,4b6174,344757
croajiro-noct|648399,f4e58c,bfcac7,334b5d
gumoss-flower||prop=acorn,flower
jolthog-cryst|dfd4cf,f6ece2,83d7e6,627eab
pengullet-lux|334852,f3f3de,f2d663,202d39
penking-lux|4b5356,f7f4e3,dac877,2e3540
kingpaca-cryst|e2e7e0,f6f8ec,9fc9dc,6a99b9
tanzee-ignis|c18442,f0d6a1,e57a44,6d4533
mau-cryst|c8e5e8,e7f6ea,a3d8e9,4c859e
foxparks-cryst|9bcadf,e2f0eb,81d1eb,355878
killamari-primo|e6d6d3,f6eeeb,dba0ae,97678a
eikthyrdeer-terra|ddd8c2,f5ecd0,a69e6c,5e6458
caprity-noct|af83bd,f5e0cf,964e9f,5b416c
turtacle-terra|c4b56e,f0e6bf,92824e,55543c
hangyu-cryst|beb8db,ece3ef,9a9bd0,676794
woolipop-terra|e1c9a6,f7e7c5,99745c,775047
azurobe-cryst|bfd3da,f0f4e8,6493b5,4b708b
kelpsea-ignis|d45e50,f5dfa1,b34e47,723b44
ribbuny-botan|a9d9b1,f5f2cd,d8ca6d,639e7b
gloopie-primo|db9bac,fae5e6,eac0c8,846c8c
univolt-cryst|87aec2,d4e5dd,a8d7e9,547c99
gobfin-ignis|b9584c,efcfa8,d98964,663b45
loupmoon-cryst|9cbccc,e5efe6,ccafc0,577190
elphidran-aqua|527eb9,cee6d8,72cddd,354c80
vanwyrm-cryst|91b8cc,dce8dd,baddec,55718f
polapup-terra|99775b,ebd1a4,b99a5b,5e483b
leezpunk-ignis|654c69,cdb889,da8250,312a43
gorirat-terra|a87948,e4c596,895b3f,5a392c
surfent-terra|667889,d5cc9f,d0b66d,454d65
robinquill-terra|a89659,e2d3aa,ba765b,5b653c
wixen-noct|77518f,d8c4e3,9c6ec6,402f5c
katress-ignis|ad554d,efdfc5,e58858,643547
helzephyr-lux|383f48,63717c,eac94f,202632
elgrove-cryst|d0e0e6,eff3e9,78d6e9,5b8896
fenglope-lux|5e6f77,dfd9b9,dcbe62,384959
dinossom-lux|bcb05b,f0d7a2,d98b8f,6f7440
bushi-noct|55517b,c9c7d5,9985d0,2f374c
mammorest-cryst|9a9fa5,d6d5cb,dbe5f0,5a6e87
finsider-ignis|dc8fa3,f4d9cc,e36b7d,4a3d56
petallia-ignis|c39ca6,f0e2d5,dfacb1,856b71
incineram-noct|504858,e6dccb,9d78b5,2b293b
dazzi-noct|504a59,c5bfcc,d3ae58,302b3c
pyrin-noct|675487,d8b9ea,8bdcf0,303047
relaxaurus-lux|e1c848,f3e7ae,c8aa42,746b43|crest=bolt
beakon-cryst|95b5ce,ecede3,b2d5e7,536e8a
ghangler-ignis|a34e4e,e5d7c8,aa6a84,442f41
rayhound-cryst|6b84a9,d7e1dd,7dc6e9,35445f
menasting-terra|8e856a,c3ad78,dbc774,4c4840
needoll-noct|8970aa,dcd2b2,c7b66f,4c4167
mossanda-lux|e0bd58,f3e8c3,c79b43,454747|crest=bolt
chillet-ignis|efb0c2,fff0db,d77f9d,9e466e
moldron-cryst|88a9c6,d0e4e9,9bdaef,506d8e
broncherry-aqua|89bccc,e9e5c0,e0c66f,4c788a
dumud-gild|d9ba42,f3df72,e7cc5e,7a7239
kitsun-noct|4d425f,ae90c0,c887ed,322b45
blazehowl-noct|685472,c9b2d0,84d7e5,373646
warsect-terra|857c4c,c4b783,d2be66,474b3d
sibelyx-primo|d5d5c8,f2f0e0,a7a67b,71745d
shroomer-noct|b0a4c4,e2d5e3,9c67a3,6b5b83
jormuntide-ignis|6c3d43,d1ccc0,d6503e,302c3b
suzaku-aqua|426bae,c3d9e5,64a8cf,303b6b
quivern-botan|d9e6af,f4f1d4,9bc878,6f9660
skutlass-ignis|70494b,ddd8c8,bc7771,322b3b
reptyro-cryst|646b78,bec9c7,75cad8,363c4c
starryon-primo|bfc5bf,e9e6d7,c2b880,66727c
pierdon-cryst|7baec5,c7dfea,a0d4e9,4a708c
cryolinx-terra|7f8e7b,d5d6b8,b4b373,515b4c
wumpo-botan|b4d986,ebefce,dea278,475340
blazamut-ryu|6a5c72,c1b0c4,a87ccd,3f3549
dualith-noct|71677d,b5a9c0,c089d6,42394d
prixter-lux|ad984e,d8c47e,ceb760,635936
tetroise-primo|af9e69,e1d4a8,ddc376,69603f
nitemary-botan|78a462,dce8ba,91bd68,3f563b
smokie-cryst|739db1,d8e6dd,7cd2e5,354b65
whalaska-ignis|dda6ac,fae9d8,edc1b9,9d727c
celesdir-noct|575c87,beabc5,9975c2,343454
knocklem-ignis|8f5854,c9b197,de9755,4e3640
snock-terra|cc9a5a,efd487,9c835a,5a4e42
solmora-lux|d4bb56,efe6b9,dccf98,95814b
eidrolon-ignis|4f4a48,dad7c8,d99a55,2d3034
lyleen-noct|6c89b4,d3e0df,72bac9,3d4569
faleris-aqua|3b6483,c1d9d8,5fa9c1,2b4058
bellanoir-libero|bfa2bf,f0dce4,da95b2,493b5b
frostallion-noct|716681,d6c8d6,b39b69,3d3550
`;

const numeric = new Set(['bulk','neck','leg','head','length','height','tentacles','legs']);
function anatomy(text='') {
  const out={};
  for(const token of text.trim().split(/\s+/).filter(Boolean)){
    const [key,value]=token.split('=');
    out[key]=value===undefined?true:['iris','headColor','muzzleColor','faceTint'].includes(key)?parseInt(value,16):numeric.has(key)?Number(value):value;
  }
  return out;
}
function colors(text) { return text?.split(',').map(v=>parseInt(v,16)); }
const studies=new Map(BASE_STUDIES.trim().split('\n').map(line=>{
  const [id,family,palette,details]=line.split('|');
  return [id,Object.freeze({id,family,palette:colors(palette),...anatomy(details)})];
}));
const variantStudies=new Map(VARIANT_STUDIES.trim().split('\n').map(line=>{
  const [id,palette,details]=line.split('|');return[id,{...(palette?{palette:colors(palette)}:{}),...anatomy(details)}];
}));
const profiles=new Map();
export function getPalModelProfile(idOrSpecies){
  const species=typeof idOrSpecies==='string'?PAL_BY_ID.get(idOrSpecies):idOrSpecies;
  if(!species)throw new Error(`Unknown Pal model ID: ${idOrSpecies}`);
  if(profiles.has(species.id))return profiles.get(species.id);
  const baseId=species.variantOf||species.id,base=studies.get(baseId);
  if(!base)throw new Error(`Pal silhouette study missing: ${baseId}`);
  const profile=Object.freeze({bulk:1,neck:1,leg:.7,head:1,length:1,height:1,eyes:'normal',face:'cute',...base,...variantStudies.get(species.id),id:species.id,baseId,profileKey:species.id,variantOf:species.variantOf||null,sourcePortrait:species.portrait});
  profiles.set(species.id,profile);return profile;
}
export const PAL_MODEL_PROFILES=Object.freeze(Object.fromEntries(PAL_CATALOG.map(p=>[p.id,getPalModelProfile(p)])));
export const PAL_MODEL_FAMILIES=Object.freeze([...new Set(Object.values(PAL_MODEL_PROFILES).map(p=>p.family))]);
