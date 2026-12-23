/**
 * dsh-reasoning-slider — 浏览器半侧
 * ----------------------------------------------------------------------------
 * 作为官方模型菜单的扩展存在：模型座、模型搜索与选择仍归 ui-model-selection；
 * 本插件只在 conversation.input.model.options 增加入口、在 keyed pane 里渲染滑轨。
 * 这样不会遮住官方模型座的 label/options/pane 子槽。
 */

window.__ModuleLoader__.load({
	id: "dsh-reasoning-slider",
	factory: (require) => {
		const module = { exports: {} };
		const exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");
		const h = React.createElement;
		const { useEffect, useRef, useState, useSyncExternalStore } = React;

		const NS = "reasoning-slider";
		const PANE_KEY = "reasoning-slider";

		function modelFor(state) {
			const current = state.current;
			if (current === null) return undefined;
			for (const group of state.groups ?? []) {
				if (group.id !== current.provider) continue;
				const model = group.models.find((candidate) => candidate.id === current.model);
				if (model !== void 0) return { current, group, model };
			}
			return undefined;
		}

		function clamp(value, min, max) {
			return Math.max(min, Math.min(max, value));
		}

		/** A thick, pointer-draggable discrete slider. */
		function EffortSlider({ efforts, index, disabled, label, onChange, onCommit }) {
			const trackRef = useRef(null);
			const draggingRef = useRef(false);
			const [dragging, setDragging] = useState(false);
			const lastIndex = Math.max(1, efforts.length - 1);
			const shownIndex = clamp(Math.round(index), 0, lastIndex);
			const positionForIndex = (value) => {
				const ratio = efforts.length <= 1 ? 0 : clamp(value / lastIndex, 0, 1);
				const percent = ratio * 100;
				const offset = 15 - 30 * ratio;
				const sign = offset < 0 ? "- " : "+ ";
				return "calc(" + percent + "% " + sign + Math.abs(offset) + "px)";
			};
			const positionFor = (clientX) => {
				const track = trackRef.current;
				if (track === null || efforts.length <= 1) return 0;
				const rect = track.getBoundingClientRect();
				return clamp((clientX - rect.left - 30) / Math.max(1, rect.width - 60) * lastIndex, 0, lastIndex);
			};
			const snap = (position) => clamp(Math.round(position), 0, lastIndex);
			const onPointerDown = (event) => {
				if (disabled) return;
				event.preventDefault();
				event.currentTarget.setPointerCapture(event.pointerId);
				draggingRef.current = true;
				setDragging(true);
				onChange(snap(positionFor(event.clientX)));
			};
			const onPointerMove = (event) => {
				if (!draggingRef.current) return;
				onChange(snap(positionFor(event.clientX)));
			};
			const finishPointer = (event) => {
				if (!draggingRef.current) return;
				const next = snap(positionFor(event.clientX));
				draggingRef.current = false;
				setDragging(false);
				onChange(next);
				onCommit(next);
				if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
			};
			const onKeyDown = (event) => {
				if (disabled) return;
				const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
				if (direction === 0) return;
				event.preventDefault();
				const next = clamp(shownIndex + direction, 0, lastIndex);
				onChange(next);
				onCommit(next);
			};
			return h("div", {
				ref: trackRef,
				className: "dsh-reasoning-slider__slider",
				"data-dragging": dragging ? "true" : "false",
				role: "slider",
				"aria-orientation": "horizontal",
				tabIndex: disabled ? -1 : 0,
				"aria-label": label,
				"aria-valuemin": 0,
				"aria-valuemax": lastIndex,
				"aria-valuenow": shownIndex,
				"aria-valuetext": efforts[shownIndex]?.name ?? "",
				onPointerDown,
				onPointerMove,
				onPointerUp: finishPointer,
				onPointerCancel: finishPointer,
				onKeyDown,
				children: h("div", { className: "dsh-reasoning-slider__range" }, [
					h("span", { className: "dsh-reasoning-slider__rail", key: "rail" }),
					h("span", {
						className: "dsh-reasoning-slider__fill",
						key: "fill",
						style: { width: positionForIndex(shownIndex) }
					}),
					...efforts.map((effort, effortIndex) => h("span", {
						className: "dsh-reasoning-slider__tick",
						key: effort.id,
						"data-active": effortIndex <= shownIndex ? "true" : "false",
						"data-major": effortIndex === shownIndex ? "true" : "false",
						style: { left: positionForIndex(effortIndex) },
						title: effort.description
					})),
					h("span", {
						className: "dsh-reasoning-slider__thumb",
						key: "thumb",
						style: { left: positionForIndex(shownIndex) }
					})
				])
			});
		}

		function ChevronIcon() {
			return h("svg", {
				className: "dsh-reasoning-option__chevron",
				viewBox: "0 0 24 24",
				"aria-hidden": "true",
				children: h("path", {
					d: "m9 6 6 6-6 6",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "2",
					strokeLinecap: "round",
					strokeLinejoin: "round"
				})
			});
		}

		/**
		 * Add one root-menu row. It is a menuitem owned by the official model menu;
		 * openPane keeps focus and Escape handling in that owner.
		 */
		function ReasoningOption({ locked, openPane, directory, t }) {
			const state = useSyncExternalStore(
				(listener) => directory.subscribe(listener),
				() => directory.getSnapshot()
			);
			const current = modelFor(state);
			const reasoning = current?.model?.reasoning;
			if (current === undefined || reasoning === undefined || reasoning.efforts.length < 2) return null;

			const selectedId = state.current?.reasoningEffort ?? reasoning.defaultEffort
				?? reasoning.efforts[Math.floor(reasoning.efforts.length / 2)]?.id;
			const selected = reasoning.efforts.find((effort) => effort.id === selectedId);

			return h("button", {
				type: "button",
				role: "menuitem",
				className: "dsh-reasoning-option",
				"data-model-menu-pane": PANE_KEY,
				"aria-label": t("optionAria", { effort: selected?.name ?? t("unsupported") }),
				disabled: locked === true,
				onClick: () => openPane({ key: PANE_KEY, title: t("sliderTitle") }),
				children: [
					h("span", { className: "dsh-reasoning-option__label", key: "label" }, t("sliderTitle")),
					h("span", { className: "dsh-reasoning-option__value", key: "value" }, selected?.name ?? t("unsupported")),
					h(ChevronIcon, { key: "chevron" })
				]
			});
		}

		function ReasoningPane({ locked, reportFailure, directory, select, t }) {
			const state = useSyncExternalStore(
				(listener) => directory.subscribe(listener),
				() => directory.getSnapshot()
			);
			const [pendingIndex, setPendingIndex] = useState(null);
			const [committing, setCommitting] = useState(false);
			const current = modelFor(state);
			const reasoning = current?.model?.reasoning;
			const efforts = reasoning?.efforts ?? [];
			const selectedId = state.current?.reasoningEffort ?? reasoning?.defaultEffort
				?? efforts[Math.floor(efforts.length / 2)]?.id;
			const selectedIndex = Math.max(0, efforts.findIndex((effort) => effort.id === selectedId));
			const currentKey = current === undefined ? "" : `${current.current.provider}\u0000${current.model.id}`;

			useEffect(() => {
				setPendingIndex(null);
			}, [currentKey, state.current?.reasoningEffort]);

			const busy = locked === true || committing || state.status === "selecting";
			const displayIndex = pendingIndex === null ? selectedIndex : clamp(pendingIndex, 0, Math.max(0, efforts.length - 1));
			const displaySelected = efforts[displayIndex];
			const isMax = efforts.length > 1 && displayIndex === efforts.length - 1;

			const commitEffort = async (index) => {
				if (busy || current === undefined) return;
				const effort = efforts[index];
				if (effort === undefined || effort.id === selectedId) {
					setPendingIndex(null);
					return;
				}
				setCommitting(true);
				let failure;
				try {
					const result = await select({
						provider: current.group.id,
						model: current.model.id,
						reasoningEffort: effort.id
					});
					if (result === undefined) failure = t("unsupported");
					else if (result.ok === false) failure = result.error.message;
				} catch (error) {
					failure = error instanceof Error ? error.message : String(error);
				}
				if (failure !== undefined) reportFailure(t("error", { message: failure }));
				setPendingIndex(null);
				setCommitting(false);
			};

			if (efforts.length < 2) {
				return h("div", { className: "dsh-reasoning-pane__status", role: "status" },
					state.status === "loading" ? t("loading") : t("noReasoning"));
			}

			return h("div", {
				className: "dsh-reasoning-pane",
				"data-busy": busy ? "true" : "false",
				"data-max": isMax ? "true" : "false"
			}, [
				h("div", { className: "dsh-reasoning-pane__header", key: "header" }, [
					h("span", { className: "dsh-reasoning-pane__eyebrow", key: "eyebrow" }, t("label")),
					h("strong", { className: "dsh-reasoning-pane__value", key: "value" }, displaySelected?.name ?? t("unsupported"))
				]),
				h("div", { className: "dsh-reasoning-slider__scale", key: "scale", "aria-hidden": "true" }, [
					h("span", { key: "efficient" }, t("efficient")),
					h("span", { key: "capable" }, t("capable"))
				]),
				h(EffortSlider, {
					efforts,
					index: displayIndex,
					disabled: busy,
					label: t("aria", { effort: displaySelected?.name ?? t("unsupported") }),
					onChange: setPendingIndex,
					onCommit: commitEffort
				}),
				h("div", { className: "dsh-reasoning-pane__hint", key: "hint" }, t("hint"))
			]);
		}

		const zh = {
			label: "推理强度",
			sliderTitle: "推理强度滑杆",
			optionAria: "推理强度滑杆：{effort}",
			efficient: "更高效",
			capable: "更智能",
			loading: "正在刷新模型列表…",
			noReasoning: "当前模型没有可用的推理强度档位。",
			unsupported: "不可用",
			aria: "推理强度：{effort}",
			hint: "拖动或点击刻度，松手后提交",
			error: "设置失败：{message}"
		};
		const en = {
			label: "Reasoning",
			sliderTitle: "Reasoning slider",
			optionAria: "Reasoning slider: {effort}",
			efficient: "More efficient",
			capable: "More capable",
			loading: "Refreshing models…",
			noReasoning: "This model has no reasoning levels.",
			unsupported: "Unavailable",
			aria: "Reasoning effort: {effort}",
			hint: "Drag or click a tick; release to apply",
			error: "Unable to update effort: {message}"
		};

		const STYLE_ID = "dsh-reasoning-slider-styles";
		const PLUGIN_ID = "dsh-reasoning-slider";
		const CSS = `
.dsh-reasoning-option{display:flex;width:100%;min-height:32px;align-items:center;justify-content:space-between;gap:10px;padding:5px 8px;border:0;border-radius:9px;background:transparent;color:inherit;text-align:left;font:inherit;font-size:11px;line-height:16px;cursor:pointer;transition:background-color .14s ease}
.dsh-reasoning-option:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,#f2f3f5)}
.dsh-reasoning-option:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary,#3b82f6);outline-offset:-2px}
.dsh-reasoning-option:disabled{color:var(--dsw-alias-label-dimmed,#a1a7b1);cursor:default}
.dsh-reasoning-option__label{font-weight:600}
.dsh-reasoning-option__value{min-width:0;overflow:hidden;color:var(--dsw-alias-state-business-primary,#3b82f6);font-size:10px;text-overflow:ellipsis;white-space:nowrap}
.dsh-reasoning-option__chevron{width:14px;height:14px;flex:none;color:currentColor}
.dsh-reasoning-pane{display:flex;min-width:0;flex-direction:column;gap:4px;padding:4px 2px 2px;color:var(--dsw-alias-label-primary,#17191d)}
.dsh-reasoning-pane__header{display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:0 2px}
.dsh-reasoning-pane__eyebrow{color:var(--dsw-alias-label-secondary,#616a78);font-size:10px;line-height:16px}
.dsh-reasoning-pane__value{color:var(--dsw-alias-state-business-primary,#3b82f6);font-size:11px;font-weight:650}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-pane__value{color:#9751e8}
.dsh-reasoning-pane__status{padding:14px 6px;color:var(--dsw-alias-label-secondary,#616a78);font-size:11px;line-height:17px}
.dsh-reasoning-pane__hint{padding:0 2px;color:var(--dsw-alias-label-tertiary,#858d99);font-size:9px;line-height:14px}
.dsh-reasoning-slider__scale{display:flex;align-items:center;justify-content:space-between;margin:2px 2px 0;color:var(--dsw-alias-label-tertiary,#858d99);font-size:9px;line-height:13px}
.dsh-reasoning-slider__slider{height:40px;margin:1px 0 2px;touch-action:none;cursor:grab;outline:0}
.dsh-reasoning-slider__slider:active,.dsh-reasoning-slider__slider[data-dragging='true']{cursor:grabbing}
.dsh-reasoning-slider__slider:focus-visible{border-radius:12px;box-shadow:0 0 0 3px rgb(59 130 246 / 18%)}
.dsh-reasoning-slider__range{position:relative;height:40px;margin:0 15px}
.dsh-reasoning-slider__rail{position:absolute;top:50%;right:0;left:0;height:24px;transform:translateY(-50%);border-radius:12px;background:var(--dsw-alias-state-idle-primary,#e7e7e9);box-shadow:inset 0 1px 2px rgb(0 0 0 / 10%),inset 0 0 0 1px var(--dsw-alias-border-l1,#0000000a)}
.dsh-reasoning-slider__fill{position:absolute;z-index:1;top:50%;left:0;height:24px;min-width:0;transform:translateY(-50%);border-radius:12px;background:linear-gradient(90deg,#339cff 0%,#3d8df7 100%);box-shadow:inset 0 1px 1px rgb(255 255 255 / 14%);transition:width .2s cubic-bezier(.2,.8,.3,1)}
.dsh-reasoning-slider__fill::after{position:absolute;top:0;right:auto;bottom:0;left:-40%;width:35%;border-radius:999px;background:linear-gradient(105deg,transparent 0%,rgb(255 255 255 / 0%) 20%,rgb(255 255 255 / 84%) 50%,rgb(221 200 255 / 32%) 80%,transparent 100%);content:'';filter:blur(2px);opacity:0}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill{background:linear-gradient(90deg,#326fff 0%,#7057e9 56%,#a855f7 100%);overflow:hidden;animation:dsh-reasoning-max-flash 1.05s ease-in-out infinite}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill::after{opacity:1;animation:dsh-reasoning-max-sweep .95s linear infinite}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill::before{position:absolute;top:-10px;right:-12px;bottom:-10px;width:32px;border-radius:50%;background:rgb(224 201 255 / 76%);content:'';filter:blur(8px);opacity:.9;animation:dsh-reasoning-max-tail .82s ease-in-out infinite}
.dsh-reasoning-slider__tick{position:absolute;z-index:2;top:50%;width:5px;height:5px;border-radius:50%;transform:translate(-50%,-50%);background:var(--dsw-alias-label-caption,#b8b9bd);transition:background-color .16s ease,transform .16s ease}
.dsh-reasoning-slider__tick[data-active='true']{background:#7bbdff}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__tick[data-active='true']{background:#c29af6}
.dsh-reasoning-slider__tick[data-major='true']{width:8px;height:8px;transform:translate(-50%,-50%);background:#fff;box-shadow:0 0 0 1px rgb(59 130 246 / 28%)}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__tick[data-major='true']{box-shadow:0 0 0 1px rgb(168 85 247 / 40%)}
.dsh-reasoning-slider__thumb{position:absolute;z-index:3;top:50%;width:30px;height:30px;margin-left:0;transform:translate(-50%,-50%);border:1px solid #dadadd;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(20 30 50 / 12%),0 3px 8px rgb(20 30 50 / 8%);transition:left .18s cubic-bezier(.2,.9,.25,1),box-shadow .18s ease,transform .18s ease}
.dsh-reasoning-slider__slider:hover .dsh-reasoning-slider__thumb{box-shadow:0 1px 2px rgb(20 30 50 / 14%),0 4px 10px rgb(20 30 50 / 10%);transform:translate(-50%,-50%) scale(1.04)}
.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__thumb{border-color:#cdb2ef;box-shadow:0 0 0 3px rgb(168 85 247 / 14%),0 0 16px rgb(168 85 247 / 58%),0 2px 6px rgb(20 30 50 / 12%);animation:dsh-reasoning-max-pulse 1.35s ease-in-out infinite}
@keyframes dsh-reasoning-max-flash{0%,100%{filter:saturate(1) brightness(1);box-shadow:inset 0 1px 1px rgb(255 255 255 / 14%),0 0 6px rgb(168 85 247 / 20%)}50%{filter:saturate(1.45) brightness(1.16);box-shadow:inset 0 1px 1px rgb(255 255 255 / 24%),0 0 16px rgb(168 85 247 / 72%),0 0 30px rgb(192 132 252 / 28%)}}
@keyframes dsh-reasoning-max-tail{0%,100%{opacity:.35;transform:scale(.78)}50%{opacity:1;transform:scale(1.15)}}
@keyframes dsh-reasoning-max-sweep{0%{transform:translateX(-130%);opacity:0}25%{opacity:.85}75%{opacity:.85}100%{transform:translateX(520%);opacity:0}}
@keyframes dsh-reasoning-max-pulse{0%,100%{filter:saturate(1);transform:translate(-50%,-50%) scale(1)}50%{filter:saturate(1.35) brightness(1.12);transform:translate(-50%,-50%) scale(1.1)}}
@media (prefers-reduced-motion:reduce){.dsh-reasoning-slider__fill,.dsh-reasoning-slider__thumb{transition:none}.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill,.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill::after,.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__fill::before,.dsh-reasoning-pane[data-max='true'] .dsh-reasoning-slider__thumb{animation:none}}
`;

		/** Mount the stylesheet for the owning plugin lifetime. */
		function installReasoningStyles() {
			if (typeof document === "undefined") return () => {};
			if (document.getElementById(STYLE_ID) !== null) return () => {};
			const style = document.createElement("style");
			style.id = STYLE_ID;
			style.dataset.plugin = PLUGIN_ID;
			style.dataset.pluginCss = PLUGIN_ID + "/reasoning-model.css";
			style.textContent = CSS;
			document.head.appendChild(style);
			return () => {
				style.remove();
			};
		}

		// 只列 apply() 真正读到的服务。slots/locale 是扩展与文案的硬依赖；
		// modelDirectories 由 ui-model-selection 提供，模型目录与提交语义都由它统一拥有。
		const inject = ["slots", "locale", "modelDirectories"];

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-reasoning-slider: dictionaries");
			ctx.effect(() => installReasoningStyles(), "dsh-reasoning-slider: styles");
			const t = ctx.locale.bind(NS);

			ctx.inject(["slots", "modelDirectories"], (scope) => {
				const models = scope.modelDirectories;
				const injected = (sessionId) => {
					const directory = models.directoryFor(sessionId);
					return {
						directory: directory.store,
						select: (selection) => directory.select(selection)
					};
				};

				scope.slots.inject("conversation.input.model.options", () => scope.slots.register({
					name: "conversation.input.model.options",
					id: PANE_KEY,
					order: 20,
					label: () => t("sliderTitle"),
					locale: NS,
					inject: injected
				}, ReasoningOption));

				scope.slots.inject("conversation.input.model.pane", () => scope.slots.register({
					name: "conversation.input.model.pane",
					key: PANE_KEY,
					locale: NS,
					inject: injected
				}, ReasoningPane));
			});
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});
