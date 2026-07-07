import { SITE_URL } from '../constants/site';

function socialIconUrl(filename) {
  return `${SITE_URL}/${filename}`;
}

/** Icons offered in the social block image picker. */
export const SOCIAL_ICONS = [
  { content: 'Facebook', image: socialIconUrl('facebook.png') },
  { content: 'Instagram', image: socialIconUrl('instagram.png') },
  { content: 'LinkedIn', image: socialIconUrl('linkedin.png') },
  { content: 'X', image: socialIconUrl('x.png') },
];

/** Default social block dropped from the editor palette. */
export const DEFAULT_SOCIAL_BLOCK = {
  data: {
    value: {
      elements: [
        { name: 'facebook', href: '#', target: '_blank', src: socialIconUrl('facebook.png') },
        { name: 'instagram', href: '#', target: '_blank', src: socialIconUrl('instagram.png') },
        { name: 'linkedin', href: '#', target: '_blank', src: socialIconUrl('linkedin.png') },
        { name: 'x', href: '#', target: '_blank', src: socialIconUrl('x.png') },
      ],
    },
  },
  attributes: {
    align: 'center',
    mode: 'horizontal',
    'icon-size': '24px',
    'icon-padding': '0px',
    padding: '10px 25px',
  },
};
