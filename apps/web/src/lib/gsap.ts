'use client';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { Flip } from 'gsap/Flip';
import { Draggable } from 'gsap/Draggable';
import { InertiaPlugin } from 'gsap/InertiaPlugin';
import { CustomEase } from 'gsap/CustomEase';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';

let registered = false;

export function registerGsapPlugins() {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(
    ScrollTrigger,
    SplitText,
    Flip,
    Draggable,
    InertiaPlugin,
    CustomEase,
    ScrambleTextPlugin,
  );
  ScrollTrigger.config({ ignoreMobileResize: true });
  registered = true;
}

registerGsapPlugins();

export {
  gsap,
  ScrollTrigger,
  SplitText,
  Flip,
  Draggable,
  InertiaPlugin,
  CustomEase,
  ScrambleTextPlugin,
};
