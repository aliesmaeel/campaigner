import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import CodePanel, { str, key, token } from '../CodePanel';
import Details from '../Details';
import FlowStrip from '../FlowStrip';

const mediaMock = (matches) => () => ({ matches, addEventListener() {}, removeEventListener() {} });

beforeEach(() => {
  // jsdom has no matchMedia; FlowStrip's reduced-motion hook reads it.
  window.matchMedia = mediaMock(false);
});

const isLine = (_, el) => el.classList.contains('icode__l');

test('CodePanel renders one numbered line per entry and highlights user tokens', () => {
  render(
    <CodePanel
      file="index.html"
      lang="HTML"
      lines={[<>{key('apiKey')}: {str(<>'{token('YOUR_API_KEY', true)}'</>)}</>, <>plain line</>]}
      copyText="x"
      onCopy={() => {}}
    />,
  );
  expect(screen.getAllByText(isLine)).toHaveLength(2);
  expect(screen.getByText('index.html')).toBeInTheDocument();
  expect(screen.getByText('YOUR_API_KEY')).toHaveClass('tok--warn');
});

test('CodePanel copy button hands the full text to onCopy', () => {
  const onCopy = jest.fn();
  render(<CodePanel file="f" lines={[<>a</>]} copyText="full text" onCopy={onCopy} />);
  fireEvent.click(screen.getByRole('button', { name: /copy/i }));
  expect(onCopy).toHaveBeenCalledWith('full text');
});

test('Details is collapsed until clicked', () => {
  render(<Details label="More"><p>hidden guidance</p></Details>);
  expect(screen.queryByText('hidden guidance')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /more/i }));
  expect(screen.getByText('hidden guidance')).toBeInTheDocument();
});

test('FlowStrip renders every beat and plays by default', () => {
  const steps = [
    { icon: <i />, title: 'One', sub: 'a' },
    { icon: <i />, title: 'Two', sub: 'b' },
    { icon: <i />, title: 'Three', sub: 'c' },
  ];
  render(<FlowStrip steps={steps} playKey="form" />);
  expect(screen.getByText('One')).toBeInTheDocument();
  expect(screen.getByText('Three')).toBeInTheDocument();
  expect(screen.getByLabelText('One → Two → Three')).toHaveClass('iflow--3', 'iflow--play');
});

test('FlowStrip is static when the user prefers reduced motion', () => {
  window.matchMedia = mediaMock(true);
  render(<FlowStrip steps={[{ icon: <i />, title: 'A', sub: '' }]} playKey="x" />);
  expect(screen.getByLabelText('A')).toHaveClass('iflow--static');
});
