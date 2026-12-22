# Paw assets: fur-segmented paws from bear_03 (typing frame).
# Body layer (body.png): bear_01 with side arms erased beside pillow, feathered.
from PIL import Image, ImageFilter
import numpy as np
base='/home/hatch/workspace/yierbubu-bear-fork/src/assets/cutouts/'
out='/home/hatch/workspace/yierbubu-bear-fork/src/assets/paws/'
src=Image.open(base+'bear_03.png').convert('RGBA')
def make(box,rest,name):
    crop=src.crop(box); arr=np.array(crop).astype(float)
    r,g,b=arr[:,:,0],arr[:,:,1],arr[:,:,2]
    fur=(r>160)&(g>128)&(b>100)&((r-b)>14)&((r-b)<100)&((r-g)<58)
    a=np.where(fur,255,0).astype(np.uint8)
    am=Image.fromarray(a).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2))
    # keep only largest-ish central blob: mask to ellipse around center
    from PIL import ImageDraw
    e=Image.new('L',crop.size,0); d=ImageDraw.Draw(e)
    w,h=crop.size; d.ellipse([2,2,w-3,h-3],fill=255); e=e.filter(ImageFilter.GaussianBlur(3))
    alpha=(np.array(am).astype(float)*np.array(e)/255)
    furimg=np.where(fur[:,:,None],arr[:,:,:3],np.array([238,222,200],float))
    blur=np.array(Image.fromarray(furimg.astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float)
    arr[:,:,:3]=np.where(fur[:,:,None],arr[:,:,:3],blur)
    arr[:,:,3]=np.clip(alpha*1.7,0,255)
    crop=Image.fromarray(arr.astype(np.uint8))
    crop=crop.resize((58,45),Image.LANCZOS)
    canvas=Image.new('RGBA',(320,320),(0,0,0,0))
    canvas.alpha_composite(crop,(rest[0]-29,rest[1]-22))
    canvas.save(out+name); print(name,canvas.getchannel('A').getbbox())
make((92,218,178,288),(64,228),'paw_left.png')
make((185,218,271,288),(256,228),'paw_right.png')
