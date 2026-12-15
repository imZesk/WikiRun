import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { SignOut } from 'koala-icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogIcon, DialogTitle } from '@/components/ui/dialog';
import { format_countdown, title_to_path } from '../../shared/format_utils';
import { game_url, post_to_game } from '../../shared/game_bridge';
import { use_countdown, use_game_bridge, type game_bridge_handlers } from '../../hooks/use_game_bridge';
import './retro_window.css';

interface retro_chrome_props {
  /** Title of the page on screen (window title and address bar). */
  page_title: string | null;
  src: string;
  frame_ref: RefObject<HTMLIFrameElement | null>;
  frame_title: string;
  /** Status bar cells, left to right. */
  status: ReactNode;
  label: string;
  className?: string;
}

/**
 * An old-browser window (2005 chrome) around a same-origin iframe of game.html.
 * The game keeps its own CSS and DOM; nothing of the modern site leaks in or out
 * except the postMessage bridge.
 */
export function RetroChrome({ page_title, src, frame_ref, frame_title, status, label, className }: retro_chrome_props) {
  const address = `http://www.wikirun.org/wiki/${page_title ? title_to_path(page_title) : ''}`;
  return (
    <section className={`wr_retro_window ${className ?? ''}`} aria-label={label} data-slot="retro_window">
      <div className="wr_retro_titlebar">
        <img src="/favicon.svg" alt="" className="wr_retro_titlebar_icon" />
        <span className="wr_retro_title">{page_title ?? 'Loading…'} - WikiRun, the free race - Web Browser</span>
      </div>
      <div className="wr_retro_menubar" aria-hidden="true">
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span>Favorites</span>
        <span>Tools</span>
        <span>Help</span>
      </div>
      <div className="wr_retro_addressbar">
        <span className="wr_retro_nav_button" aria-hidden="true">◀ Back</span>
        <span className="wr_retro_nav_button" aria-hidden="true">▶</span>
        <span className="wr_retro_address_label">Address</span>
        <span className="wr_retro_address" data-testid="retro_address">
          <img src="/favicon.svg" alt="" width={14} height={14} />
          {address}
        </span>
        <span className="wr_retro_go" aria-hidden="true">Go</span>
      </div>
      <div className="wr_retro_viewport">
        <iframe ref={frame_ref} src={src} title={frame_title} referrerPolicy="same-origin" />
      </div>
      <div className="wr_retro_statusbar" role="status" aria-live="off">
        {status}
      </div>
    </section>
  );
}

interface retro_window_props extends game_bridge_handlers {
  attempt_id: string;
  className?: string;
}

/** The race: the MonoBook game of one attempt in the retro window, with clicks and the countdown in the status bar. */
export function RetroWindow({ attempt_id, className, on_finished, on_navigate }: retro_window_props) {
  const frame_ref = useRef<HTMLIFrameElement>(null);
  const [give_up_open, set_give_up_open] = useState(false);
  const state = use_game_bridge(frame_ref, attempt_id, { on_finished, on_navigate, on_give_up_request: () => set_give_up_open(true) });
  const remaining = use_countdown(state.remaining_ms);

  /** Every way of closing the dialog answers the game exactly once. */
  const answer_give_up = (confirmed: boolean) => {
    set_give_up_open(false);
    post_to_game(frame_ref.current?.contentWindow, { kind: 'give_up_answer', confirmed });
  };

  return (
    <>
    <Dialog open={give_up_open} onOpenChange={(open) => (open ? set_give_up_open(true) : answer_give_up(false))}>
      <DialogContent>
        <DialogIcon><SignOut /></DialogIcon>
        <DialogHeader>
          <DialogTitle>Give up this race</DialogTitle>
          <DialogDescription>The race ends now and scores 0 points</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep racing</Button>
          </DialogClose>
          <Button variant="destructive" onClick={() => answer_give_up(true)}>Give up</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <RetroChrome
      className={className}
      label="Race window"
      page_title={state.current_title}
      src={game_url(attempt_id)}
      frame_ref={frame_ref}
      frame_title="WikiRun race (classic view)"
      status={
        <>
          <span className="wr_retro_status_cell">{state.error ? state.error : state.ready ? 'Done' : 'Opening page…'}</span>
          <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Target: {state.target_title ?? '…'}</span>
          <span className="wr_retro_status_cell">Clicks: {state.hops}</span>
          <span className={`wr_retro_status_cell ${remaining !== null && remaining <= 30000 ? 'wr_retro_status_low' : ''}`}>
            {remaining === null ? '--:--' : format_countdown(remaining)}
          </span>
          <span className="wr_retro_status_cell wr_retro_status_hide_narrow">Internet</span>
        </>
      }
    />
    </>
  );
}
