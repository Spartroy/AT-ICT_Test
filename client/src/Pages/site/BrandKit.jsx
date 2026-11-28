import React, { useState } from 'react';
import { Surface, Tag, Headline, Wavy, CtaWhatsApp, BrandHeader, Avatar, Card, Button, Chip, Badge, Field, Input, Select, Textarea,
  ProgressBar, StatCard, RouteTimeline, Tabs, Table, Modal, Toast, EmptyState, Skeleton, SiteFooterStrip } from '../../components/brand';

/** Dev-only gallery of the brand components in the three kits (route /brand, LTR and RTL toggle). */
const STEPS = [{ title: 'Read the question', text: 'Find the command word first.' }, { title: 'Plan the marks', text: 'One point per mark.' }, { title: 'Write it short', text: 'Match the mark scheme.' }];

function Kit({ kit }) {
  const [tab, setTab] = useState('a');
  const [on, setOn] = useState(true);
  const [open, setOpen] = useState(false);
  return (
    <Surface kit={kit} dots mark className="at-sec">
      <div className="wrap" style={{ display: 'grid', gap: 28 }}>
        <BrandHeader />
        <Tag>kit-{kit}</Tag>
        <Headline as="h2" style={{ fontSize: 'clamp(2.2rem,6vw,4.4rem)' }}>The command word is an <b><Wavy>instruction.</Wavy></b></Headline>
        <p className="at-ar">الكلمة الأمرية هي التعليمات.</p>
        <div className="ctas" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <CtaWhatsApp /><Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="ghost">Ghost</Button>
        </div>
        <div className="at-grid-3">
          <StatCard value="7 / 10" label="Group size" /><StatCard value="82" label="Marks" />
          <Card tag="Student" title="Card title"><p>Rounded 24px card with a 2px outline.</p></Card>
        </div>
        <ProgressBar value={64} label="Chapter progress" />
        <RouteTimeline steps={STEPS} />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip on={on} onClick={() => setOn(!on)}>Chip</Chip><Badge>1</Badge><Badge tag>Full</Badge>
          <Tabs label="Role" tabs={[{ id: 'a', label: 'Student' }, { id: 'b', label: 'Parent' }]} value={tab} onChange={setTab} />
        </div>
        <div className="at-grid-3">
          <Field label="Name"><Input placeholder="Name" /></Field>
          <Field label="Chapter"><Select><option>Chapter 1</option></Select></Field>
          <Field label="Note" error="This field is required"><Textarea aria-invalid="true" /></Field>
        </div>
        <Table><thead><tr><th>Student</th><th>Group</th></tr></thead><tbody><tr><td>Example</td><td>7 / 10</td></tr><tr><td>Example</td><td>10 / 10</td></tr></tbody></Table>
        <EmptyState tag="Nothing yet" title="No recordings" action={<Button onClick={() => setOpen(true)}>Open modal</Button>} />
        <Skeleton height={48} />
        <SiteFooterStrip />
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Modal" kit={kit}><p>Modal content.</p><Button onClick={() => setOpen(false)}>Close</Button></Modal>
    </Surface>
  );
}

export default function BrandKit() {
  const [rtl, setRtl] = useState(false);
  return (
    <div className="brandkit" dir={rtl ? 'rtl' : 'ltr'}>
      <div style={{ position: 'fixed', top: 8, insetInlineEnd: 8, zIndex: 50 }}><Button onClick={() => setRtl(!rtl)}>{rtl ? 'LTR' : 'RTL'}</Button></div>
      {['dark', 'red', 'cream'].map(k => <Kit key={k} kit={k} />)}
      <Toast>Toast message</Toast>
      <Avatar src="/brand/ahmad-800.jpg" size={0} style={{ display: 'none' }} />
    </div>
  );
}
