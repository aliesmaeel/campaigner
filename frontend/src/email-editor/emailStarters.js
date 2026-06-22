import { BlockManager, BasicType, AdvancedType } from 'easy-email-core';

function block(type, overrides = {}) {
  const def = BlockManager.getBlockByType(type);
  if (!def) throw new Error(`Unknown block type: ${type}`);
  return def.create(overrides);
}

function text(content, attrs = {}) {
  return block(AdvancedType.TEXT, {
    data: { value: { content } },
    attributes: { padding: '10px 25px', ...attrs },
  });
}

function button(label, href = '#', attrs = {}) {
  return block(AdvancedType.BUTTON, {
    data: { value: { content: label } },
    attributes: {
      href,
      'background-color': '#2563eb',
      color: '#ffffff',
      'border-radius': '6px',
      padding: '12px 32px',
      ...attrs,
    },
  });
}

function singleColumnSection(contentBlocks, sectionAttrs = {}) {
  const column = block(BasicType.COLUMN, { children: contentBlocks });
  return block(BasicType.SECTION, {
    children: [column],
    attributes: {
      'background-color': '#ffffff',
      padding: '0px',
      ...sectionAttrs,
    },
  });
}

function unsubscribeSection() {
  return singleColumnSection(
    [
      text(
        '<p style="text-align:center;margin:0;color:#9ca3af;font-size:12px;line-height:1.6;">'
        + 'You are receiving this email because you subscribed to our list.<br/>'
        + '<a href="{{unsubscribe_url}}" target="_blank" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>'
        + '</p>',
        { padding: '20px 40px', 'background-color': '#f9fafb' },
      ),
    ],
    { 'background-color': '#f9fafb', padding: '0px' },
  );
}

export function createBlankTemplate(subject = '', subTitle = '') {
  const page = block(BasicType.PAGE, {
    attributes: { 'background-color': '#ffffff', width: '600px' },
  });
  page.children[0].children = [
    singleColumnSection([
      text('<p style="margin:0;color:#374151;font-size:15px;line-height:1.7;">Write your email content here.</p>'),
    ]),
    unsubscribeSection(),
  ];
  return { subject, subTitle, content: page };
}

function newsletterTemplate() {
  const page = block(BasicType.PAGE, {
    attributes: { 'background-color': '#f3f4f6', width: '600px' },
  });
  page.children[0].children = [
    singleColumnSection(
      [text('<h1 style="margin:0;color:#ffffff;font-size:26px;font-weight:700;text-align:center;">Your Company</h1>')],
      { 'background-color': '#1d4ed8', padding: '24px 0px' },
    ),
    singleColumnSection([
      text(
        '<h2 style="margin:0 0 16px;color:#111827;font-size:22px;">Hello {{name}} 👋</h2>'
        + '<p style="margin:0 0 20px;color:#4b5563;font-size:15px;line-height:1.7;">Welcome to our latest newsletter. Here\'s what we\'ve been working on this month.</p>'
        + '<p style="margin:0 0 28px;color:#4b5563;font-size:15px;line-height:1.7;">We\'re thrilled to announce major improvements to our platform.</p>',
      ),
      button('Read More →', '#', { 'background-color': '#1d4ed8' }),
    ], { padding: '0px' }),
    unsubscribeSection(),
  ];
  return {
    subject: 'Newsletter',
    subTitle: 'Clean newsletter layout',
    content: page,
  };
}

function promotionalTemplate() {
  const page = block(BasicType.PAGE, {
    attributes: { 'background-color': '#fffbeb', width: '600px' },
  });
  page.children[0].children = [
    singleColumnSection(
      [
        text(
          '<p style="margin:0 0 8px;color:#fffbeb;font-size:14px;font-weight:600;text-transform:uppercase;letter-spacing:2px;text-align:center;">Limited Time Offer</p>'
          + '<h1 style="margin:0 0 12px;color:#ffffff;font-size:48px;font-weight:800;line-height:1;text-align:center;">50% OFF</h1>'
          + '<p style="margin:0;color:#fef3c7;font-size:17px;text-align:center;">Everything in our store — this weekend only</p>',
        ),
      ],
      { 'background-color': '#f59e0b', padding: '48px 0px' },
    ),
    singleColumnSection([
      text(
        '<p style="margin:0 0 8px;color:#374151;font-size:16px;text-align:center;">Hi {{name}},</p>'
        + '<p style="margin:0 0 28px;color:#6b7280;font-size:15px;line-height:1.7;text-align:center;">Don\'t miss our biggest sale. Use code <strong>SAVE50</strong> at checkout.</p>',
      ),
      button('Shop Now →', '#', { 'background-color': '#d97706' }),
    ]),
    unsubscribeSection(),
  ];
  return {
    subject: 'Special offer inside',
    subTitle: 'Bold offer with CTA',
    content: page,
  };
}

function welcomeTemplate() {
  const page = block(BasicType.PAGE, {
    attributes: { 'background-color': '#f0fdf4', width: '600px' },
  });
  page.children[0].children = [
    singleColumnSection(
      [
        text(
          '<p style="margin:0 0 16px;font-size:28px;text-align:center;">👋</p>'
          + '<h1 style="margin:0;color:#ffffff;font-size:26px;font-weight:700;text-align:center;">Welcome aboard!</h1>',
        ),
      ],
      { 'background-color': '#059669', padding: '36px 0px' },
    ),
    singleColumnSection([
      text(
        '<p style="margin:0 0 20px;color:#111827;font-size:17px;font-weight:600;">Hi {{name}}, we\'re so glad you\'re here.</p>'
        + '<p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.7;">Your account is ready. Here\'s how to get started:</p>'
        + '<p style="margin:0 0 12px;color:#374151;font-size:15px;"><strong>1.</strong> Complete your profile</p>'
        + '<p style="margin:0 0 12px;color:#374151;font-size:15px;"><strong>2.</strong> Explore features</p>'
        + '<p style="margin:0 0 28px;color:#374151;font-size:15px;"><strong>3.</strong> Invite your team</p>',
      ),
      button('Get Started →', '#', { 'background-color': '#059669' }),
    ]),
    unsubscribeSection(),
  ];
  return {
    subject: 'Welcome!',
    subTitle: 'Onboarding email',
    content: page,
  };
}

function announcementTemplate() {
  const page = block(BasicType.PAGE, {
    attributes: { 'background-color': '#faf5ff', width: '600px' },
  });
  page.children[0].children = [
    singleColumnSection([
      text(
        '<p style="margin:0 0 20px;text-align:center;"><span style="display:inline-block;background:#ede9fe;color:#7c3aed;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:2px;padding:6px 16px;border-radius:20px;">Announcement</span></p>'
        + '<h1 style="margin:0 0 16px;color:#111827;font-size:28px;font-weight:800;line-height:1.3;text-align:center;">We\'re launching something big</h1>'
        + '<p style="margin:0;color:#6b7280;font-size:16px;line-height:1.7;text-align:center;">Hi {{name}}, after months of hard work, we\'re excited to share what we\'ve been building.</p>',
      ),
    ], { padding: '40px 0px 0px' }),
    singleColumnSection(
      [
        text(
          '<p style="margin:0 0 8px;color:#5b21b6;font-size:14px;font-weight:600;text-align:center;">KEY HIGHLIGHTS</p>'
          + '<p style="margin:0;color:#374151;font-size:15px;line-height:1.8;text-align:center;">✦ Feature one<br/>✦ Feature two<br/>✦ Feature three</p>',
        ),
      ],
      { 'background-color': '#f5f3ff', padding: '28px 0px' },
    ),
    singleColumnSection([
      text('<p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.7;text-align:center;">Ready to experience it? Click below to be among the first to try it.</p>'),
      button('Learn More →', '#', { 'background-color': '#7c3aed' }),
    ]),
    unsubscribeSection(),
  ];
  return {
    subject: 'Big announcement',
    subTitle: 'Product or news update',
    content: page,
  };
}

export const TEMPLATES = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Start from scratch',
    color: '#374151',
    data: createBlankTemplate(),
  },
  {
    id: 'newsletter',
    name: 'Newsletter',
    description: 'Clean newsletter layout',
    color: '#1d4ed8',
    data: newsletterTemplate(),
  },
  {
    id: 'promotional',
    name: 'Promotional',
    description: 'Bold offer with CTA',
    color: '#d97706',
    data: promotionalTemplate(),
  },
  {
    id: 'welcome',
    name: 'Welcome',
    description: 'Onboarding email',
    color: '#059669',
    data: welcomeTemplate(),
  },
  {
    id: 'announcement',
    name: 'Announcement',
    description: 'Product or news update',
    color: '#7c3aed',
    data: announcementTemplate(),
  },
];

export function getStarterData(starterId) {
  const starter = TEMPLATES.find((t) => t.id === starterId);
  if (!starter) return createBlankTemplate();
  return JSON.parse(JSON.stringify(starter.data));
}
