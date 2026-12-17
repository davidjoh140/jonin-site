-- Post styles David approves once in Jonin Hub -> Overview -> Post styles (Dec 17 2026). Applied in Supabase.
-- status: approved | review | off. Only approved kinds are built by pipeline/social_week.py.
-- in_builder: the Social week job can make this style; the rest are one-off posts made in chat.
create table if not exists public.social_templates (
  key text primary key,
  name text not null,
  about text,
  where_to text[] not null default '{}',
  status text not null default 'review' check (status in ('approved','review','off')),
  in_builder boolean not null default false,
  sample_post_id bigint references public.social_posts(id) on delete set null,
  sample_b64 text,
  notes text,
  sort int not null default 100,
  updated_at timestamptz not null default now()
);
alter table public.social_templates enable row level security;

insert into public.social_templates (key,name,about,where_to,status,in_builder,sort) values
 ('new_sale','New sale','Significant sales only: $5k+, a new record, or the week''s top 2.','{ig_feed,fb_page,ig_story}','approved',true,10),
 ('report','Weekly market report','Monday carousel: top 10 sales, records, movers, card to watch.','{ig_feed,fb_page,ig_story,groups,reddit}','approved',true,20),
 ('hero','Hero one-off','Single big image with a gold label: records, grails, sold-fast, announcements.','{ig_feed,fb_page,ig_story}','approved',false,30),
 ('spotlight','Character / grail spotlight','One character''s best cards, or one grail card.','{ig_feed,fb_page,ig_story,groups,reddit}','review',true,40),
 ('sold_listed','Sold vs listed','A card''s last sale next to the cheapest live listing.','{ig_feed,fb_page,ig_story}','off',true,50),
 ('vote','Community vote','Current top 3 in a card vote.','{ig_feed,fb_page,ig_story}','review',true,60),
 ('most_valuable','Most valuable (character)','A character''s 5 most valuable cards. Price-based.','{ig_feed,fb_page,groups,reddit}','review',true,65),
 ('guide','Guide / news','Cover image for a guide or news post.','{ig_feed,fb_page,groups,reddit}','review',true,70),
 ('set_top5','Set top 5 sales','Carousel for one set''s top 5 graded sales.','{ig_feed,fb_page,ig_story,groups,reddit}','review',false,80),
 ('art_spotlight','Art spotlight','One card''s art with a short story.','{ig_feed,fb_page,ig_story}','review',false,90),
 ('progress','Site progress','What''s new on jonin.cards, ending with an ask.','{ig_feed,fb_page,ig_story}','review',false,100)
on conflict (key) do nothing;
