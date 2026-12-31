/**
 * dsh-reasoning-slider — 浏览器半侧
 * ----------------------------------------------------------------------------
 * 作为官方模型菜单的扩展存在：模型座、模型搜索与选择仍归 ui-model-selection；
 * 本插件在 conversation.input.model.options 根菜单里直接内嵌推理滑杆，并把
 * 官方那条「推理等级」入口隐藏，避免同一设置出现两个入口。
 */

window.__ModuleLoader__.load({
	id: "dsh-reasoning-slider",
	factory: (require) => {
		const module = { exports: {} };
		const exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		const React = require("react");
		const h = React.createElement;
		const { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } = React;

		const NS = "reasoning-slider";
		const MODEL_NS = "model";
		const INLINE_ATTR = "data-reasoning-slider-inline";
		const HIDDEN_ATTR = "data-reasoning-slider-row-hidden";

		function modelFor(state, current = state.current) {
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

		/**
		 * Find the official root-menu effort row by its localized label. The
		 * official row is a direct menu button whose first cell carries
		 * menu.effort; our inline header uses the same word and is marked so
		 * it can never be mistaken for that row.
		 */
		function findOfficialEffortRow(menu, label) {
			const rows = menu.querySelectorAll(':scope > button[role="menuitem"]');
			for (const row of rows) {
				if (row.hasAttribute("data-model-menu-pane")) continue;
				if (row.hasAttribute(INLINE_ATTR)) continue;
				const head = row.firstElementChild;
				if (head !== null && (head.textContent ?? "").trim() === label) return row;
			}
			return null;
		}

		/** A thick, pointer-draggable discrete slider. */
		function EffortSlider({ efforts, index, disabled, label, hint, onChange, onCommit }) {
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
				let next;
				if (event.key === "ArrowRight" || event.key === "ArrowUp") next = shownIndex + 1;
				else if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = shownIndex - 1;
				else if (event.key === "Home") next = 0;
				else if (event.key === "End") next = lastIndex;
				else return;
				event.preventDefault();
				event.stopPropagation();
				next = clamp(next, 0, lastIndex);
				if (next === shownIndex) return;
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
				"aria-disabled": disabled ? "true" : undefined,
				"aria-valuemin": 0,
				"aria-valuemax": lastIndex,
				"aria-valuenow": shownIndex,
				"aria-valuetext": efforts[shownIndex]?.name ?? "",
				title: hint,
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
						key: effort.id === undefined ? "provider-default" : `effort:${effort.id}`,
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

		/**
		 * Inline reasoning slider in the official root menu. It takes the place
		 * of the official effort row (hidden below) and commits through the
		 * shared model directory, so model selection and failure toasts still
		 * belong to ui-model-selection.
		 */
		function ReasoningInline({ locked, reportFailure, directory, select, t, tModel }) {
			const state = useSyncExternalStore(
				(listener) => directory.subscribe(listener),
				() => directory.getSnapshot()
			);
			const [pendingIndex, setPendingIndex] = useState(null);
			const [committing, setCommitting] = useState(false);
			const sectionRef = useRef(null);
			const current = modelFor(state);
			const reasoning = current?.model?.reasoning;
			const levels = reasoning?.efforts ?? [];
			// 与官方菜单一致：未声明默认档时，省略档位表示交给提供方决定。
			const providerDefault = reasoning?.defaultEffort === undefined && levels.length >= 2;
			const efforts = providerDefault ? [{ id: undefined, name: tModel("effort.providerDefault") }, ...levels] : levels;
			const selectedId = state.current?.reasoningEffort ?? reasoning?.defaultEffort;
			const selectedIndex = efforts.findIndex((effort) => effort.id === selectedId);
			const currentKey = current === undefined ? "" : `${current.current.provider}\u0000${current.model.id}`;
			const show = levels.length >= 2 && selectedIndex >= 0;

			useEffect(() => {
				setPendingIndex(null);
			}, [currentKey, state.current?.reasoningEffort]);

			const officialEffortLabel = tModel("menu.effort");
			useLayoutEffect(() => {
				if (!show) return undefined;
				const section = sectionRef.current;
				if (section === null) return undefined;
				const menu = section.closest("[data-model-menu]");
				if (menu === null) return undefined;
				const row = findOfficialEffortRow(menu, officialEffortLabel);
				if (row === null) return undefined;
				const previousHidden = row.hidden;
				const previousDisabled = row.disabled;
				row.hidden = true;
				row.disabled = true;
				row.setAttribute(HIDDEN_ATTR, "");
				return () => {
					row.removeAttribute(HIDDEN_ATTR);
					row.hidden = previousHidden;
					row.disabled = previousDisabled;
				};
			}, [show, officialEffortLabel]);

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
						...(effort.id === undefined ? {} : { reasoningEffort: effort.id })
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

			const commitAt = (target) => {
				if (busy || !show) return;
				const next = clamp(target, 0, efforts.length - 1);
				if (next === displayIndex) return;
				setPendingIndex(next);
				void commitEffort(next);
			};

			const onHeaderKeyDown = (event) => {
				if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") return;
				event.preventDefault();
				event.stopPropagation();
				const target = event.key === "Home"
					? 0
					: event.key === "End"
						? efforts.length - 1
						: displayIndex + (event.key === "ArrowRight" ? 1 : -1);
				commitAt(target);
			};

			if (!show) {
				return null;
			}

			return h("div", {
				ref: sectionRef,
				className: "dsh-reasoning-inline",
				role: "group",
				"aria-label": t("label"),
				[INLINE_ATTR]: "",
				"data-busy": busy ? "true" : "false",
				"data-max": isMax ? "true" : "false"
			}, [
				h("button", {
					key: "header",
					type: "button",
					role: "menuitem",
					className: "dsh-reasoning-inline__header",
					[INLINE_ATTR]: "",
					disabled: busy,
					"aria-label": t("headerAria", { effort: displaySelected?.name ?? t("unsupported") }),
					title: t("hint"),
					onClick: () => {
						const track = sectionRef.current?.querySelector?.('[role="slider"]');
						track?.focus?.();
					},
					onKeyDown: onHeaderKeyDown,
					children: [
						h("span", { className: "dsh-reasoning-inline__label", key: "label" }, t("label")),
						h("span", { className: "dsh-reasoning-inline__value", key: "value" }, displaySelected?.name ?? t("unsupported"))
					]
				}),
				h("div", { className: "dsh-reasoning-inline__scale", key: "scale", "aria-hidden": "true" }, [
					h("span", { key: "efficient" }, providerDefault ? efforts[0].name : t("efficient")),
					h("span", { key: "capable" }, t("capable"))
				]),
				h(EffortSlider, {
					efforts,
					index: displayIndex,
					disabled: busy,
					label: t("aria", { effort: displaySelected?.name ?? t("unsupported") }),
					hint: t("hint"),
					onChange: setPendingIndex,
					onCommit: commitEffort
				})
			]);
		}

		const zh = {
			label: "推理等级",
			headerAria: "推理等级：{effort}。按 Enter 聚焦滑杆，左右方向键调节。",
			efficient: "更高效",
			capable: "更智能",
			unsupported: "不可用",
			aria: "推理等级：{effort}",
			hint: "拖动或点击刻度，松手后提交",
			error: "设置失败：{message}"
		};
		const en = {
			label: "Effort",
			headerAria: "Effort: {effort}. Press Enter to focus the slider; use the left and right arrow keys to adjust.",
			efficient: "More efficient",
			capable: "More capable",
			unsupported: "Unavailable",
			aria: "Effort: {effort}",
			hint: "Drag or click a tick; release to apply",
			error: "Unable to update effort: {message}"
		};

		const STYLE_ID = "dsh-reasoning-slider-styles";
		const PLUGIN_ID = "dsh-reasoning-slider";
		const CSS = `
.dsh-reasoning-inline{display:flex;min-width:0;flex-direction:column;gap:2px;margin:2px 0 1px;padding:4px 0 3px;border-top:1px solid var(--dsw-alias-border-l1,#eceef1);color:var(--dsw-alias-label-primary,#17191d)}
.dsh-reasoning-inline__header{display:flex;width:100%;min-height:34px;align-items:center;justify-content:space-between;gap:10px;padding:0 8px;border:0;border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:20px;text-align:left;cursor:default;outline:none}
.dsh-reasoning-inline__header:focus-visible{background:var(--dsw-alias-interactive-bg-hover,#f2f3f5);box-shadow:inset 0 0 0 2px var(--dsw-alias-state-business-primary,#3b82f6)}
.dsh-reasoning-inline__header:disabled{color:var(--dsw-alias-label-dimmed,#a1a7b1);cursor:default}
.dsh-reasoning-inline__label{flex:0 0 auto;white-space:nowrap}
.dsh-reasoning-inline__value{flex:1 1 auto;min-width:0;overflow:hidden;color:var(--dsw-alias-label-tertiary,#858d99);font-size:13px;line-height:20px;text-align:right;text-overflow:ellipsis;white-space:nowrap}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-inline__value{color:#9751e8}
.dsh-reasoning-inline__scale{display:flex;align-items:center;justify-content:space-between;margin:0 10px;color:var(--dsw-alias-label-tertiary,#858d99);font-size:9px;line-height:13px}
[data-model-menu] > button[data-reasoning-slider-row-hidden]{display:none!important}
.dsh-reasoning-slider__slider{height:40px;margin:1px 0 2px;touch-action:none;cursor:grab;outline:0}
.dsh-reasoning-slider__slider:active,.dsh-reasoning-slider__slider[data-dragging='true']{cursor:grabbing}
.dsh-reasoning-slider__slider:focus-visible{border-radius:12px;box-shadow:0 0 0 3px rgb(59 130 246 / 18%)}
.dsh-reasoning-slider__range{position:relative;height:40px;margin:0 15px}
.dsh-reasoning-slider__rail{position:absolute;top:50%;right:0;left:0;height:24px;transform:translateY(-50%);border-radius:12px;background:var(--dsw-alias-state-idle-primary,#e7e7e9);box-shadow:inset 0 1px 2px rgb(0 0 0 / 10%),inset 0 0 0 1px var(--dsw-alias-border-l1,#0000000a)}
.dsh-reasoning-slider__fill{position:absolute;z-index:1;top:50%;left:0;height:24px;min-width:0;transform:translateY(-50%);border-radius:12px;background:linear-gradient(90deg,#339cff 0%,#3d8df7 100%);box-shadow:inset 0 1px 1px rgb(255 255 255 / 14%);transition:width .2s cubic-bezier(.2,.8,.3,1)}
.dsh-reasoning-slider__fill::after{position:absolute;top:0;right:auto;bottom:0;left:-40%;width:35%;border-radius:999px;background:linear-gradient(105deg,transparent 0%,rgb(255 255 255 / 0%) 20%,rgb(255 255 255 / 84%) 50%,rgb(221 200 255 / 32%) 80%,transparent 100%);content:'';filter:blur(2px);opacity:0}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill{background:linear-gradient(90deg,#326fff 0%,#7057e9 56%,#a855f7 100%);overflow:hidden;animation:dsh-reasoning-max-flash 1.05s ease-in-out infinite}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill::after{opacity:1;animation:dsh-reasoning-max-sweep .95s linear infinite}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill::before{position:absolute;top:-10px;right:-12px;bottom:-10px;width:32px;border-radius:50%;background:rgb(224 201 255 / 76%);content:'';filter:blur(8px);opacity:.9;animation:dsh-reasoning-max-tail .82s ease-in-out infinite}
.dsh-reasoning-slider__tick{position:absolute;z-index:2;top:50%;width:5px;height:5px;border-radius:50%;transform:translate(-50%,-50%);background:var(--dsw-alias-label-caption,#b8b9bd);transition:background-color .16s ease,transform .16s ease}
.dsh-reasoning-slider__tick[data-active='true']{background:#7bbdff}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__tick[data-active='true']{background:#c29af6}
.dsh-reasoning-slider__tick[data-major='true']{width:8px;height:8px;transform:translate(-50%,-50%);background:#fff;box-shadow:0 0 0 1px rgb(59 130 246 / 28%)}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__tick[data-major='true']{box-shadow:0 0 0 1px rgb(168 85 247 / 40%)}
.dsh-reasoning-slider__thumb{position:absolute;z-index:3;top:50%;width:30px;height:30px;margin-left:0;transform:translate(-50%,-50%);border:1px solid #dadadd;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(20 30 50 / 12%),0 3px 8px rgb(20 30 50 / 8%);transition:left .18s cubic-bezier(.2,.9,.25,1),box-shadow .18s ease,transform .18s ease}
.dsh-reasoning-slider__slider:hover .dsh-reasoning-slider__thumb{box-shadow:0 1px 2px rgb(20 30 50 / 14%),0 4px 10px rgb(20 30 50 / 10%);transform:translate(-50%,-50%) scale(1.04)}
.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__thumb{border-color:#cdb2ef;box-shadow:0 0 0 3px rgb(168 85 247 / 14%),0 0 16px rgb(168 85 247 / 58%),0 2px 6px rgb(20 30 50 / 12%);animation:dsh-reasoning-max-pulse 1.35s ease-in-out infinite}
@keyframes dsh-reasoning-max-flash{0%,100%{filter:saturate(1) brightness(1);box-shadow:inset 0 1px 1px rgb(255 255 255 / 14%),0 0 6px rgb(168 85 247 / 20%)}50%{filter:saturate(1.45) brightness(1.16);box-shadow:inset 0 1px 1px rgb(255 255 255 / 24%),0 0 16px rgb(168 85 247 / 72%),0 0 30px rgb(192 132 252 / 28%)}}
@keyframes dsh-reasoning-max-tail{0%,100%{opacity:.35;transform:scale(.78)}50%{opacity:1;transform:scale(1.15)}}
@keyframes dsh-reasoning-max-sweep{0%{transform:translateX(-130%);opacity:0}25%{opacity:.85}75%{opacity:.85}100%{transform:translateX(520%);opacity:0}}
@keyframes dsh-reasoning-max-pulse{0%,100%{filter:saturate(1);transform:translate(-50%,-50%) scale(1)}50%{filter:saturate(1.35) brightness(1.12);transform:translate(-50%,-50%) scale(1.1)}}
@media (prefers-reduced-motion:reduce){.dsh-reasoning-slider__fill,.dsh-reasoning-slider__thumb{transition:none}.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill,.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill::after,.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__fill::before,.dsh-reasoning-inline[data-max='true'] .dsh-reasoning-slider__thumb{animation:none}}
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

		// 模型列表打开时根菜单滑杆已经卸载。两个官方入口共用当前会话的目录，
		// 在原请求中补档位，避免先提交 Default、再异步覆盖用户刚做的选择。
		function installSwitchDefault(directory) {
			const original = directory.select;
			const own = Object.hasOwn(directory, "select");
			const select = (selection) => {
				const state = directory.store.getSnapshot();
				const previous = state.current;
				if (previous?.provider !== selection.provider || previous?.model !== selection.model) {
					const reasoning = modelFor(state, selection)?.model.reasoning;
					// /model 会主动带上目录默认值，输入框的模型菜单则省略该字段。
					const implicit = selection.reasoningEffort === undefined || selection.reasoningEffort === reasoning?.defaultEffort;
					if (implicit && reasoning?.efforts?.some((level) => level.id === "high")) {
						return original.call(directory, { ...selection, reasoningEffort: "high" });
					}
				}
				return original.call(directory, selection);
			};
			directory.select = select;
			return () => {
				if (directory.select !== select) return;
				if (own) directory.select = original;
				else delete directory.select;
			};
		}

		const inject = ["slots", "locale", "modelDirectories", "uiSession"];

		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), "dsh-reasoning-slider: dictionaries");
			ctx.effect(() => installReasoningStyles(), "dsh-reasoning-slider: styles");
			const t = ctx.locale.bind(NS);
			const tModel = ctx.locale.bind(MODEL_NS);

			ctx.inject(["slots", "modelDirectories", "uiSession"], (scope) => {
				const models = scope.modelDirectories;
				const releases = new Map();
				scope.effect(() => () => Promise.all(Array.from(releases.values(), (release) => release())), "reasoning-slider: sessions");
				scope.uiSession.provide({
					resolve(binding) {
						if (releases.has(binding)) return {};
						const release = binding.ctx.effect(() => {
							const restore = installSwitchDefault(models.directoryFor(binding.sessionId));
							return () => {
								releases.delete(binding);
								restore();
							};
						}, "reasoning-slider: switch default");
						releases.set(binding, release);
						return {};
					}
				});
				const injected = (sessionId) => {
					const directory = models.directoryFor(sessionId);
					return {
						directory: directory.store,
						select: (selection) => directory.select(selection),
						tModel
					};
				};

				scope.slots.inject("conversation.input.model.options", () => scope.slots.register({
					name: "conversation.input.model.options",
					id: "reasoning-slider",
					order: -10,
					label: () => t("label"),
					locale: NS,
					inject: injected
				}, ReasoningInline));
			});
		}

		exports.apply = apply;
		exports.inject = inject;
		exports.__testing = { findOfficialEffortRow };
		return module.exports;
	}
});
