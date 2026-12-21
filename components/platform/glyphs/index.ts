// The ten sidebar glyphs and their CSS. GLYPH_CSS is every icon's rest + keyframe rules plus the
// triggers that start them when a row carries data-go (use-icon-gesture.ts sets it).
import { MailLive, MAIL_CSS } from "./mail";
import { KanbanLive, KANBAN_CSS } from "./kanban";
import { ReceiptLive, RECEIPT_CSS } from "./receipt";
import { UsersThreeLive, USERSTHREE_CSS } from "./users-three";
import { ChatLive, CHAT_CSS } from "./chat";
import { FolderLive, FOLDER_CSS } from "./folder";
import { ListChecksLive, LISTCHECKS_CSS } from "./list-checks";
import { LineUpLive, LINEUP_CSS } from "./line-up";
import { CpuLive, CPU_CSS } from "./cpu";
import { GearLive, GEAR_CSS } from "./gear";

export { MailLive, KanbanLive, ReceiptLive, UsersThreeLive, ChatLive, FolderLive, ListChecksLive, LineUpLive, CpuLive, GearLive };

const TRIGGERS = `
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-mail .ml-flap { animation: lg-mail-flap 0.85s 0s both; }
  .icon-gesture[data-go] .lg-mail .ml-fold { animation: lg-mail-fold 0.85s 0s both; }
  .icon-gesture[data-go] .lg-mail .ml-lift { animation: lg-mail-lift 0.85s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-kanban .kb-ax   { animation: lg-kanban-ax   1s 0s both; }
  .icon-gesture[data-go] .lg-kanban .kb-ay   { animation: lg-kanban-ay   1s 0s both; }
  .icon-gesture[data-go] .lg-kanban .kb-dx   { animation: lg-kanban-dx   1s 0s both; }
  .icon-gesture[data-go] .lg-kanban .kb-dy   { animation: lg-kanban-dy   1s 0s both; }
  .icon-gesture[data-go] .lg-kanban .kb-push { animation: lg-kanban-push 1s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-receipt .rc-fall  { animation: lg-receipt-fall  1.3s 0s both; }
  .icon-gesture[data-go] .lg-receipt .rc-rip   { animation: lg-receipt-rip   1.3s 0s both; }
  .icon-gesture[data-go] .lg-receipt .rc-cut   { animation: lg-receipt-cut   1.3s 0s both; }
  .icon-gesture[data-go] .lg-receipt .rc-slot  { animation: lg-receipt-slot  1.3s 0s both; }
  .icon-gesture[data-go] .lg-receipt .rc-tense { animation: lg-receipt-tense 1.3s 0s both; }
  .icon-gesture[data-go] .lg-receipt .rc-feed  { animation: lg-receipt-feed  1.3s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-u3 .u3-a      { animation: lg-u3-a-move 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-b      { animation: lg-u3-b-move 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-c      { animation: lg-u3-c-move 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-a-h    { animation: lg-u3-a-head 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-c-h    { animation: lg-u3-c-head 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-a-b    { animation: lg-u3-a-body 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-c-b    { animation: lg-u3-c-body 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-gate-c { animation: lg-u3-gate-c 0.72s 0s both; }
  .icon-gesture[data-go] .lg-u3 .u3-gate-a { animation: lg-u3-gate-a 0.72s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-chat .ct-pop { animation: lg-chat-pop 1s 0s both; }
  .icon-gesture[data-go] .lg-chat .ct-d1  { animation: lg-chat-d1 1s 0s both; }
  .icon-gesture[data-go] .lg-chat .ct-d2  { animation: lg-chat-d2 1s 0s both; }
  .icon-gesture[data-go] .lg-chat .ct-d3  { animation: lg-chat-d3 1s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-folder .fd-lid { animation: lg-folder-open 0.72s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-checks .lc-r1 { animation: lg-checks-r1 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-f1 { animation: lg-checks-f1 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r1 .lc-ln { animation: lg-checks-l1 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r1 .lc-ck { animation: lg-checks-k1 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r2 { animation: lg-checks-r2 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-f2 { animation: lg-checks-f2 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r2 .lc-ln { animation: lg-checks-l2 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r2 .lc-ck { animation: lg-checks-k2 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r3 { animation: lg-checks-r3 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-f3 { animation: lg-checks-f3 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r3 .lc-ln { animation: lg-checks-l3 1.28s 0s both; }
  .icon-gesture[data-go] .lg-checks .lc-r3 .lc-ck { animation: lg-checks-k3 1.28s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-trendline .lu-trend { animation: lg-trend-line  0.86s 0s both; }
  .icon-gesture[data-go] .lg-trendline .lu-arrow { animation: lg-trend-arrow 0.86s 0s both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-cpu .cp-core { animation: lg-cpu-core 0.95s 0s both; }
  .icon-gesture[data-go] .lg-cpu .cp-t1 { animation: lg-cpu-pin-v 0.22s 0s both; }
  .icon-gesture[data-go] .lg-cpu .cp-t2 { animation: lg-cpu-pin-v 0.22s calc(0s + 0.07s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-r1 { animation: lg-cpu-pin-h 0.22s calc(0s + 0.14s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-r2 { animation: lg-cpu-pin-h 0.22s calc(0s + 0.21s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-b2 { animation: lg-cpu-pin-v 0.22s calc(0s + 0.28s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-b1 { animation: lg-cpu-pin-v 0.22s calc(0s + 0.35s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-l2 { animation: lg-cpu-pin-h 0.22s calc(0s + 0.42s) both; }
  .icon-gesture[data-go] .lg-cpu .cp-l1 { animation: lg-cpu-pin-h 0.22s calc(0s + 0.49s) both; }
}
@media (hover: hover) and (pointer: fine) {
  .icon-gesture[data-go] .lg-gear .gr-turn { animation: lg-gear-turn 1.02s 0s both; }
}
`;

export const GLYPH_CSS = MAIL_CSS + KANBAN_CSS + RECEIPT_CSS + USERSTHREE_CSS + CHAT_CSS + FOLDER_CSS + LISTCHECKS_CSS + LINEUP_CSS + CPU_CSS + GEAR_CSS + TRIGGERS;
