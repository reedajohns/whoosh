"""Draws a simple shaded human so the real model can be tested without a real person on camera."""
import cv2, numpy as np
SKIN=(120,160,215); SHIRT=(60,60,200); PANTS=(120,70,40); SHOE=(30,30,30); HAIR=(30,45,70)
def figure(img,cx,feet,h,arms=((20,10),(20,10)),legs=((6,0),(6,0)),shirt=SHIRT):
    """arms: ((upper,fore) degrees from straight down, left then right on screen); legs likewise."""
    u=h/100.; p=lambda x,y:(int(cx+x*u),int(feet-y*u))
    def limb(a,b,r,c): cv2.line(img,a,b,c,max(1,int(2*r*u)),cv2.LINE_AA)
    def ang(o,l,d,s): r=np.deg2rad(d); return (o[0]+s*np.sin(r)*l,o[1]-np.cos(r)*l)
    for s,(t,k) in zip((-1,1),legs):
        hip=(s*5,48); kn=ang(hip,23,t,s); an=ang(kn,21,k,s)
        limb(p(*hip),p(*kn),5,PANTS); limb(p(*kn),p(*an),4,PANTS); limb(p(*an),p(an[0]+s*4,an[1]-1),3,SHOE)
    cv2.fillPoly(img,[np.array([p(-11,81),p(11,81),p(9,47),p(-9,47)])],shirt,cv2.LINE_AA)
    limb(p(-9,80),p(9,80),4,shirt)
    for s,(t,k) in zip((-1,1),arms):
        sh=(s*12,79); el=ang(sh,16,t,s); wr=ang(el,14,k,s); ha=ang(wr,3,k,s)
        limb(p(*sh),p(*el),4,shirt); limb(p(*el),p(*wr),2.8,SKIN); limb(p(*wr),p(*ha),3,SKIN)
    limb(p(0,82),p(0,88),3.5,SKIN)
    cv2.ellipse(img,p(0,93),(int(6.5*u),int(8*u)),0,0,360,SKIN,-1,cv2.LINE_AA)
    cv2.ellipse(img,p(0,96),(int(7*u),int(6*u)),0,180,360,HAIR,-1,cv2.LINE_AA)
    for s in(-1,1): cv2.circle(img,p(s*2.4,93.5),max(1,int(.8*u)),(20,20,20),-1,cv2.LINE_AA)
    cv2.ellipse(img,p(0,89.5),(int(2.5*u),int(1.2*u)),0,0,180,(60,60,150),max(1,int(.5*u)),cv2.LINE_AA)
def room(w=1280,h=720):
    y=np.linspace(0,1,h)[:,None,None]; img=(np.array([190,205,215])*(1-.25*y)).repeat(w,1).astype(np.uint8)
    img[int(h*.78):]=(95,130,165); cv2.rectangle(img,(60,120),(300,330),(150,120,90),-1); cv2.rectangle(img,(1000,300),(1240,600),(80,90,110),-1)
    return img
