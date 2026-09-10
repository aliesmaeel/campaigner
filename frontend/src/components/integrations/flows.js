import React from 'react';
import {
  FaCode, FaUserPlus, FaBolt, FaShoppingCart, FaPaperPlane, FaShieldAlt, FaComments, FaPaste, FaWpforms,
} from 'react-icons/fa';

/** Beats of the flow strip shown above every step of a path. */
export const FLOWS = {
  form: [
    { icon: <FaWpforms />, title: 'Visitor submits', sub: 'the form on your site' },
    { icon: <FaCode />, title: 'Snippet sends it', sub: 'to SwiftCampaign' },
    { icon: <FaUserPlus />, title: 'Contact created', sub: 'and tagged' },
    { icon: <FaBolt />, title: 'Drip or workflow', sub: 'runs automatically' },
  ],
  zapier: [
    { icon: <FaShoppingCart />, title: 'Something happens', sub: 'Shopify order, Typeform reply…' },
    { icon: <FaBolt />, title: 'Your Zap fires', sub: 'Zapier, Make or n8n' },
    { icon: <FaPaperPlane />, title: 'It POSTs', sub: 'to your endpoint' },
    { icon: <FaUserPlus />, title: 'Contact created', sub: 'and tagged' },
  ],
  ai: [
    { icon: <FaPaste />, title: 'Paste the address', sub: 'into Claude, ChatGPT or Cursor' },
    { icon: <FaShieldAlt />, title: 'Sign in once', sub: 'and approve access' },
    { icon: <FaComments />, title: 'Just ask', sub: "“how did last week's campaign do?”" },
  ],
};
