.DEFAULT_GOAL := help

VERSION ?= v2
LIMIT ?=

ifeq ($(VERSION),v1)
LABELER ?= me
else
LABELER ?= me-$(VERSION)
endif

UI_URL := http://localhost:5173/

.PHONY: help dev api ui review tag draft studio stats

help:
	@echo 'make dev                         Start API and review UI'
	@echo 'make review VERSION=v2          Open review dashboard'
	@echo 'make tag VERSION=v1             Open tagging dashboard'
	@echo 'make draft VERSION=v2 LIMIT=5   Generate up to 5 replies'
	@echo 'make draft VERSION=v2           Generate remaining replies'
	@echo 'make studio VERSION=v2          Start Mastra Studio'
	@echo 'make stats                       Show trace and label counts'

dev:
	$(MAKE) -j2 api ui

api:
	bun --watch src/server.ts

ui:
	cd review-ui && bun run dev --port 5173 --strictPort

review:
	open "$(UI_URL)?labeler=$(LABELER)&prompt=$(VERSION)"

tag:
	open "$(UI_URL)?labeler=$(LABELER)&prompt=$(VERSION)&mode=tag"

draft:
	REPLY_DESK_PROMPT_VERSION=$(VERSION) bun src/scripts/draft-all.ts $(LIMIT)

studio:
	REPLY_DESK_PROMPT_VERSION=$(VERSION) bun run dev

stats:
	sqlite3 -header -column data/reply-desk.db "SELECT prompt_version, COUNT(*) AS traces FROM traces GROUP BY prompt_version;"
	sqlite3 -header -column data/reply-desk.db "SELECT t.prompt_version, l.labeler, l.verdict, COUNT(*) AS n FROM labels l JOIN traces t ON t.id = l.trace_id GROUP BY t.prompt_version, l.labeler, l.verdict ORDER BY t.prompt_version, l.labeler, l.verdict;"
