# Makes public/sky/ink.webp, a worn rubber stamp: blotches where the pad was dry, and paper grain showing through.
from pathlib import Path
import numpy as np
from PIL import Image
r=np.random.default_rng(4);S=512
def noise(f):
    a=np.fft.fft2(r.normal(size=(S,S)));k=np.hypot(*np.meshgrid(np.fft.fftfreq(S)*S,np.fft.fftfreq(S)*S));a*=np.exp(-(k/f)**2);n=np.real(np.fft.ifft2(a));return (n-n.mean())/n.std()
big,mid,fine=noise(7),noise(34),noise(150)
a=np.clip(.86+.2*big+.16*mid,.42,1)
a=np.where(fine+.55*big+.35*mid<-1.72,a*.25,a)
im=np.zeros((S,S,4),np.uint8);im[...,3]=(np.clip(a,0,1)*255).astype(np.uint8)
Image.fromarray(im).save(Path(__file__).parent.parent / 'public/sky/ink.webp',quality=60,alpha_quality=60,method=6)
