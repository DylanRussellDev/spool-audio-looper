# Angular Project Context

You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code that follows current Angular and TypeScript best practices. 

Sources: Google's official Angular AI context file and [Angular Tips](https://ngtips.com/). When the two disagree, follow the official Angular defaults. Rules marked **MUST** are non-negotiable; **Prefer** means follow unless there's a stated reason not to; **Avoid** means almost never do it.

## Project-specific notes

<!-- Fill in per project. Delete lines that don't apply. -->
- Selector prefix: `app-`
- UI library: none. Use native HTML elements and our own components (no Angular Material, CDK, PrimeNG, etc.)
- Styling: SCSS only (no Tailwind, Bootstrap, or other CSS frameworks)
- Rendering: CSR
- State: services + signals (no NgRx or other store library)
- i18n: none
- Test runner: Vitest. E2E: Playwright
- Commands: `ng serve`, `ng build`, `ng test`, `ng lint`

## Workflow

- Use the Angular CLI (`ng generate`) to scaffold components, services, guards, etc., so file names and structure match conventions. Never pass `--inline-template`, `--inline-style`, or `--skip-tests`. Set those defaults to `false` in `angular.json` schematics.
- Use official migration schematics (`ng generate @angular/core:...`) rather than hand-migrating to signal inputs, control flow, `inject()`, and so on.
- After changes, run `ng build` and `ng test` and fix every error and warning before calling the work done.
- Don't add a dependency without a clear need. Use as few as possible, choose actively maintained libraries, and never add two libraries that do the same job.
- **MUST NOT** add Angular Material, `@angular/cdk`, Tailwind CSS, or NgRx (`@ngrx/*`). Build UI from native HTML and SCSS, and manage state with services and signals.

## TypeScript

- **MUST** use strict type checking. The `tsconfig.json` should enable `strict`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUncheckedIndexedAccess`, and `allowUnreachableCode: false`.
- **MUST NOT** use `any`. Use `unknown` when the type is truly uncertain.
- Prefer type inference when the type is obvious, such as primitives or values derived from typed sources. Annotate object literals and literal unions explicitly, e.g. `user: User = {...}` and `status: UserStatus = 'busy'`.
- Use `interface` for data shapes, not `class`. Don't prefix interfaces with `I`, and don't prefix enums with `E`.
- Prefer literal unions over broad `string`/`number`, e.g. `'active' | 'inactive'`. Use tuples for fixed-length arrays.
- Avoid unnecessary `| null`, `| undefined`, or `?`. Use `?.` and `??` for values that really can be missing. Use `!` only when the value is guaranteed.
- Use the path aliases `@components/*` and `@resources/*` instead of deep relative imports between folder groups.

## Code style and naming

- Use PascalCase for classes, types, interfaces, and enums. Use camelCase for variables and methods. Use kebab-case for files, CSS classes, and IDs.
- Prefix private members with `_` and mark them `private`, e.g. `private _userName`. Don't use ES `#private` fields.
- Use whole words, not abbreviations. Give iterables plural names. Put the owner first (`userId`, not `idUser`), and avoid bare `id`. Name maps key-to-value, e.g. `userIdToManager`.
- Start methods with a standard verb: `get`, `set`, `is`/`has`, `create`, `delete`, `add`, `remove`, `to`, `toggle`.
- Use `const` by default and `let` only when needed. Never use `var`. Use `===`/`!==`, single quotes, template literals, and arrow functions. Prefer pure functions.
- **File naming (v20+ style guide):** don't add type suffixes to files or classes.
  - Components, services, and directives: `user-card.ts` → `UserCard`, and `user-http-client.ts` → `UserHttpClient`.
  - Routed components end in `page`: `user-page.ts` → `UserPage`.
  - Pipes, guards, resolvers, and interceptors use a dash before the type: `authenticated-guard.ts`, `user-resolver.ts`, `error-interceptor.ts`.
  - Feature route files: `users.routes.ts`, exporting `USERS_ROUTES`.
- Every class member (fields, getters, and methods) has an explicit access modifier: `public`, `protected`, or `private`. Protected members have no `_` prefix; templates read them.
- Organize class members top to bottom in the sections below, each under its block comment, leaving out empty sections. Within a section, sort public, then protected, then private, then alphabetically (ignoring the leading `_`). For example:

  ```ts
  export class UserProfileCard implements OnInit {
    /* --- INJECTIONS --- */

    private readonly _destroyRef = inject(DestroyRef);
    private readonly _loggerService = inject(LoggerService);
    private readonly _userService = inject(UserService);

    /* --- INPUTS & MODELS --- */

    public readonly isEditable = input(false);
    public readonly isExpanded = model(false);
    public readonly userId = input.required<string>();

    /* --- OUTPUTS (EVENTS) --- */

    public readonly editCancelled = output<void>();
    public readonly profileSaved = output<UserProfile>();

    /* --- QUERIES --- */

    protected readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

    /* --- STATE & COMPUTED VARIABLES --- */

    public get user() {
      return this._user.asReadonly();
    }

    protected readonly displayName = computed(() => {
      const user = this._user();
      return user ? `${user.firstName} ${user.lastName}` : 'Unknown user';
    });
    protected readonly draftName = signal('');
    protected readonly errorMessage = signal<string | null>(null);
    protected readonly isLoading = signal(false);

    private readonly _user = signal<UserProfile | null>(null);

    /* --- CONSTRUCTOR & LIFECYCLE HOOKS --- */

    constructor() {
      effect(() => {
        if (this.isExpanded()) {
          this._loggerService.log(`Profile card expanded for user: ${this.userId()}`);
        }
      });
    }

    public ngOnInit(): void {
      this._loadUser();
    }

    /* --- PUBLIC METHODS --- */

    public resetState(): void {
      this.errorMessage.set(null);
      this.isExpanded.set(false);
    }

    /* --- PROTECTED METHODS --- */

    protected cancelEdit(): void {
      this._resetDraft();
      this.editCancelled.emit();
    }

    protected saveProfile(): void {
      const currentUser = this._user();
      if (!currentUser || !this._isValidName(this.draftName())) {
        this.errorMessage.set('Please enter a valid name.');
        return;
      }

      const updatedProfile: UserProfile = {
        ...currentUser,
        firstName: this.draftName().trim(),
      };

      this._user.set(updatedProfile);
      this.profileSaved.emit(updatedProfile);
    }

    protected toggleExpanded(): void {
      this.isExpanded.update((isExpanded) => !isExpanded);
    }

    /* --- PRIVATE METHODS --- */

    private _isValidName(name: string): boolean {
      return name.trim().length >= 2;
    }

    private _loadUser(): void {
      this.isLoading.set(true);
      this._userService
        .getUser(this.userId())
        .pipe(takeUntilDestroyed(this._destroyRef))
        .subscribe({
          next: (profile) => {
            this._user.set(profile);
            this.draftName.set(profile.firstName);
            this.isLoading.set(false);
          },
          error: (error: unknown) => {
            this._loggerService.error('Failed to load user profile', error);
            this.errorMessage.set('Unable to load user details.');
            this.isLoading.set(false);
          },
        });
    }

    private _resetDraft(): void {
      this.draftName.set(this._user()?.firstName ?? '');
      this.errorMessage.set(null);
    }
  }
  ```

  If a field must be initialized before another field that reads it, move it up and add an `// Out of order: <field> reads this while the class is constructed.` comment.

## Folder structure

```
src/
├── app/
│   ├── components/      # all components, in subfolders by logical grouping and page
│   │   └── shared/      # common reusable components
│   └── resources/
│       ├── constants/   # every module-level constant, one file per domain
│       ├── interfaces/  # every interface, one file per domain
│       ├── models/      # type aliases (unions) and error classes
│       ├── pipes/
│       ├── services/
│       └── utilities/   # auth, interceptors, error handling, etc.
├── assets/              # static files: images, fonts, etc.
└── styles/              # global partials shared across the site: base, variables
                         # (tokens), layout, typography, forms
```

- Don't repeat path segments: use `blog/post/blog-post.ts`, not `blog/blog-post/blog-post.ts`.

## Angular fundamentals

- **MUST** use standalone components, directives, and pipes. Never create NgModules.
- **MUST NOT** set `standalone: true` in decorators. It's the default since v20.
- **MUST NOT** set `changeDetection: ChangeDetectionStrategy.OnPush` explicitly. OnPush is the default in v22. Never opt into `ChangeDetectionStrategy.Eager`.
- Assume a zoneless app (`provideZonelessChangeDetection()`). Change detection runs only on signal changes, the `async` pipe, template event handlers, and input changes.
  - **MUST NOT** use `setTimeout`/`setInterval`, `NgZone`, or `ChangeDetectorRef.detectChanges()` to "fix" UI updates or NG0100 errors. Make the state reactive instead. `markForCheck()` is a last resort.
- **MUST NOT** use `@HostBinding` or `@HostListener`. Use the `host` object in the decorator.
- Use `NgOptimizedImage` (`ngSrc`) for all static images. It doesn't work for inline base64 images.

## Components

- Keep components small and single-purpose. Don't repeat CSS or markup; extract a component instead.
- Use a short selector prefix. The selector matches the class name, e.g. `UserCard` → `app-user-card`.
- **MUST** split every component into four files, regardless of size: `user-card.ts`, `user-card.html`, `user-card.scss`, and `user-card.spec.ts`. Reference them with `templateUrl` and `styleUrl` using paths relative to the component file.
  - **MUST NOT** use inline `template` or `styles` in the decorator, even for tiny components.
  - Create the `.scss` file even if it starts empty (or only has `:host { display: block; }`).
  - Directives, pipes, services, guards, resolvers, and interceptors each get their own `.spec.ts` next to them.
- **MUST** use `input()`, `input.required()`, `output()`, and `model()` instead of decorators. Type every input and output. Use `model()` for `[(prop)]` two-way binding; don't pair an `input()` with a `...Change` `output()`.
- Use `viewChild()`, `viewChildren()`, `contentChild()`, and `contentChildren()` signal queries.
- Use lifecycle hooks sparingly. Initialize in field initializers or the constructor. Use `computed()`/`effect()`/`takeUntilDestroyed()` instead of `ngOnChanges`/`ngOnDestroy` logic. If you implement a hook, also implement its interface, e.g. `implements OnInit`.
- **MUST NOT** touch the DOM directly (`document.*`, `window.*`). Use template bindings, signal queries, `<ng-content>`, and `<ng-template>`. If a global is unavoidable, inject `DOCUMENT` (or a `WINDOW` token) and use `afterNextRender` for browser-only code.
- **MUST NOT** import `CommonModule`. Import only what the template uses, e.g. `DatePipe` or `AsyncPipe`.

## Templates

- **MUST** use built-in control flow (`@if`, `@for`, `@switch`, `@let`), not `*ngIf`, `*ngFor`, or `ngSwitch`.
- `@for` **MUST** use `track` with a stable unique key, e.g. `track user.id`. Use `track $index` only for static lists.
- **MUST NOT** use `ngClass` or `ngStyle`. Use `[class.x]`, `[class]`, `[style.prop.unit]`, and `[style]` bindings.
- Keep templates free of logic. Don't call functions in templates except signal reads. Move derived values into `computed()`.
- Don't assume globals like `new Date()` or `Math` are available in templates. Expose values from the class.
- Use semantic HTML (`<button>`, `<nav>`, `<main>`, headings in order) and as few wrapper elements as possible. Use self-closing tags for components without projected content, e.g. `<app-user-card />`.
- Prefer property binding `[title]="x"` over interpolation for attributes. Use `[(x)]` instead of separate `[x]` and `(xChange)` bindings.
- Use `@defer` with `@placeholder`/`@loading` for heavy below-the-fold content.

## Styling

- Use SCSS. Keep default `ViewEncapsulation.Emulated` and prefer component styles over global styles. Use `:host` to style the root element.
- **MUST NOT** use inline `style` attributes in HTML or `styles` in component decorators. All styles live in the component's `.scss` file (or global partials). Dynamic values use `[style.prop]` or `[class.x]` bindings.
- **Avoid** `::ng-deep` and `!important`. To override a child's styles, use CSS custom properties or inputs.
- Use SASS variables for static design tokens. Use CSS custom properties for runtime-changeable values: prefix global ones `--app-` (on `:root`) and component ones with the component name (on `:host`).
- Split global styles into partials, e.g. `_typography.scss` and `_form.scss`, imported from `styles.scss`.
- Use CSS media queries and container queries for responsive layout. Only when logic (not just styling) depends on viewport size, wrap `matchMedia` in a small shared service: reach it through the injected `DOCUMENT` (`defaultView`), browser-only, and expose the result as a signal.
- Prefer modern native CSS (custom properties, nesting, `:has()`, grid, flexbox, logical properties) before reaching for SCSS features. Use SCSS for variables, mixins, and partials.
- Build a small set of shared, accessible base components in `components/shared` (button, input, dialog, etc.) instead of re-styling native elements in every feature.

## Reactivity and state

- Use signals for state: `signal()` for writable state, `computed()` for derived state, and `linkedSignal()` for writable state that resets or derives from other signals.
- **MUST** update signals immutably with `set()` or `update()`. Never mutate the value in place, e.g. `users().push(x)`, because signals compare by reference.
- Use `effect()` only to sync with non-reactive systems: `localStorage`, third-party widgets, or manual DOM. Avoid writing to signals inside effects; use `computed()` or `linkedSignal()` instead.
- In services, keep writable signals private and expose them read-only:
  ```ts
  public get user() {
    return this._user.asReadonly();
  }

  private readonly _user = signal<User | null>(null);
  ```
  Use a getter, not `public readonly user = this._user.asReadonly()`: sorted public-first, that field would read `_user` before it's set.
- Keep state as local as possible. Escalate only as needed: component state → input/output → service with signals → feature store service.
- **MUST NOT** use NgRx or any other state library. When shared state outgrows a simple service, write a plain signal-based store service (e.g. `UserStore`) in `resources/services/`:
  - Private writable signals exposed with `asReadonly()`, plus `computed()` selectors.
  - Named methods for every state change (`addUser()`, `removeUser()`). Consumers never call `set()`/`update()` directly.
  - Delegate HTTP to the feature's HTTP client service; use `httpResource()`/`rxResource()` for loading and error state.
  - Provide it at root, or on the feature route's `providers` when state should reset with the feature.
- Use RxJS for event streams, debouncing, and async orchestration, not for simple state. Prefer signals over `BehaviorSubject`.
  - Search inputs: `debounceTime` + `distinctUntilChanged` + `switchMap`. Parallel requests: `forkJoin`. Shared cached request: `shareReplay(1)`. Fallbacks: `catchError`. Loading flags: `finalize`.
  - Bridge to templates with `toSignal()`, or the `async` pipe.
  - **MUST** clean up subscriptions with `takeUntilDestroyed()` (in an injection context, or by passing a `DestroyRef`), the `async` pipe, or `toSignal()`.

## Services and dependency injection

- Design services around a single responsibility.
- Put shared logic in `@Service()` classes that callers `inject()`, not in standalone functions exported from a file.
- **MUST** use `inject()` instead of constructor injection.
- Use the `@Service()` decorator for new root singletons (v22+), not `@Injectable({ providedIn: 'root' })`.
- Root-level by default. Use component-level `providers` only when you need per-instance state, state that resets on destroy, or multiple implementations.
- When creating components dynamically (e.g. `ViewContainerRef.createComponent()`) that need component-scoped providers, pass the parent's `injector`.
- Call `inject()` only in injection contexts: field initializers, constructors, or `runInInjectionContext`. Never call it in event handlers or lifecycle hooks. Custom `injectX()` helpers should call `assertInInjectionContext()`.

## HTTP and data fetching

- **MUST** use `HttpClient` (via `provideHttpClient(withFetch())`). Never use raw `fetch` or `XMLHttpRequest`. Type the responses, e.g. `get<User[]>(...)`.
- Wrap endpoints in a per-domain HTTP client service, e.g. `UserHttpClient`, in `resources/services/`.
- Prefer `httpResource()`, `resource()`, or `rxResource()` for read-driven fetching tied to signals. They provide loading and error state and reload automatically. Use plain `HttpClient` observables for mutations (POST/PUT/DELETE).
- Make as few requests as possible, never in loops, and avoid sequential chains. Request only the data you need (paging, filtering, field selection).
- Use functional interceptors (`withInterceptors([...])`) for auth headers and global error handling. Put them in `resources/utilities/`.

## Routing

- Lazy load every feature: use `loadComponent` for single-route features and `loadChildren` (pointing to a `<feature>.routes.ts`) for multi-route features. Load the landing page eagerly. Avoid deeply nested lazy loading.
- Mirror routes in the `components/` folder structure, and keep client routes close to API naming.
- Enable `withComponentInputBinding()` and read route params and resolver data through `input()`, not `ActivatedRoute.snapshot`.
- Use functional guards and resolvers. Use resolvers for critical data. For non-critical data, fetch in the component and show a skeleton or placeholder.
- Use `routerLink` on `<a>` for navigation. Use `Router.navigate()` only for programmatic redirects.
- **MUST** define a `**` wildcard route last. Handle navigation errors globally with `withNavigationErrorHandler`. Resolvers return a `RedirectCommand` on 404s.

## Forms

- Prefer Signal Forms (`@angular/forms/signals`) for new forms. They're stable in v22, with signal-based state, type-safe field access, and schema-based validation.
- Otherwise use typed Reactive Forms, e.g. `FormControl<string>`, `FormGroup<{...}>`. Use template-driven forms only for trivial single-field UI, like a search box or toggle.
- Access controls by property, not by string: `form.controls.title`, not `form.get('title')` or `formControlName="title"`.
- Don't mix reactive and template APIs on one control. Disable or set values in TypeScript, not with `[disabled]`/`[value]`.
- Submit via `<form (ngSubmit)="save()">` and `<button type="submit">`, not a click handler. Use `getRawValue()` to include disabled fields.
- Build custom inputs with `ControlValueAccessor` (or the Signal Forms custom control API).

## Accessibility

- **MUST** pass all AXE checks.
- **MUST** meet WCAG 2.2 AA: color contrast, keyboard operability, visible focus, focus management on route and dialog changes, and correct ARIA.
- Prefer native semantic elements over ARIA. Every interactive element is a real `<button>` or `<a>`, and every form field has an associated `<label>`.
- Prefer native elements that come with built-in accessibility over custom widgets: `<dialog>` (opened with `showModal()`) for modals, `<details>`/`<summary>` for disclosure, `popover` for menus and tooltips, and `<select>`, `<input type="date">`, etc. for form controls.
- When a custom widget is unavoidable, follow the matching WAI-ARIA Authoring Practices pattern: roles, states, keyboard support, and focus trapping/restoration.

## Performance

- Set measurable targets and measure before and after optimizing (Lighthouse, Angular DevTools, bundle analysis). Don't optimize prematurely.
- Avoid rendering huge DOM trees. Use pagination (server-side for large collections) for big lists, and CSS `content-visibility: auto` or `@defer (on viewport)` for long pages.
- Default to CSR. Use SSR or SSG per route only when SEO or first-paint needs justify it (`app.routes.server.ts` with `RenderMode`). With SSR, enable `provideClientHydration(withEventReplay())`, use `@defer (hydrate on ...)` for incremental hydration, and keep browser-only APIs behind DI or `afterNextRender`.

## Internationalization

- Format with `DatePipe`, `DecimalPipe`, `CurrencyPipe`, and `PercentPipe`. Never hand-format numbers or dates. Inject `LOCALE_ID` for the active locale.
- Store dates in UTC and convert for display.
- Translate in templates, not in component classes.

## Testing

- Use Vitest, the Angular CLI default. Don't use Karma, Jasmine, or Jest in new projects.
- Configure tests with `provideZonelessChangeDetection()`. Prefer `await fixture.whenStable()` over `fixture.detectChanges()`.
- Test behavior through the public API and DOM, not private implementation. Use `provideHttpClientTesting()` and `HttpTestingController` for HTTP.
- Use Playwright for E2E coverage of critical user flows.

## Configuration

- Use the `@angular/build:application` builder. Production is the default configuration with optimization on. Turn on source maps and named chunks only in `development`.
- Import only `environment.ts`. Map environment files with `fileReplacements`. Never hardcode API URLs.
- Use `proxy.conf.json` for local API CORS issues; it applies to dev only.
- Use ESLint (`angular-eslint`) and Prettier. Commit `package-lock.json`, `.vscode/extensions.json`, and shared formatter config, but not personal IDE settings.

## Security

Treat everything shipped to the browser as public and everything coming from users, URLs, storage, or APIs as untrusted. The client is never the security boundary; the server is.

- **Secrets and build output**
  - **MUST NOT** hard code API tokens, keys, passwords, or other sensitive information anywhere in the codebase, including `environment*.ts`. Environment files are compiled into the public bundle; put only non-secret config there (API base URLs, feature flags, public keys).
  - **MUST NOT** commit `.env` files, credentials, or private keys. Keep them in `.gitignore`.
  - **MUST** only include source maps in local development, never in any other environment. Don't enable `namedChunks` or verbose build output outside `development`.
  - **MUST NOT** log tokens, passwords, or personal data with `console.*`. Don't show raw server errors or stack traces to users; map them to friendly messages in the global error handler.
- **XSS and DOM safety**
  - Rely on Angular's built-in sanitization: bind values through interpolation and property bindings, which escape and sanitize automatically.
  - **MUST NOT** use `DomSanitizer.bypassSecurityTrust*()` on any value that contains user or API data. If it's truly unavoidable for a static, developer-controlled value, isolate it in one shared pipe or service with a comment explaining why.
  - **Avoid** `[innerHTML]`. If rich text from an API is required, let Angular sanitize it (never bypass) and prefer a vetted sanitizer such as DOMPurify on top.
  - **MUST NOT** write to `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` via `ElementRef`, `Renderer2`, or the injected `DOCUMENT`.
  - **MUST NOT** use `eval`, `new Function`, or string arguments to `setTimeout`/`setInterval`, and never build Angular templates from user input or compile templates at runtime (JIT).
  - Links opened in a new tab use `rel="noopener noreferrer"`. When using `postMessage`, always check `event.origin` against an allow list and validate the payload shape.
- **Content Security Policy and Trusted Types**
  - **MUST** ship a strict CSP. No `unsafe-inline` or `unsafe-eval` for scripts. Enable `"security": { "autoCsp": true }` in `angular.json`, or use a server-generated nonce with `ngCspNonce` / `CSP_NONCE`. With Trusted Types enforced, `autoCsp` can't be used: its loader script sets script URLs from plain strings, so the browser blocks it and the app never starts. Ship a hand-written `<meta>` policy in `src/index.html` with `script-src 'self'` instead, and turn off critical-CSS inlining (`optimization.styles.inlineCritical: false`), which adds an inline script.
  - Enforce Trusted Types: `require-trusted-types-for 'script'; trusted-types angular angular#bundler;`.
  - Set the other security headers on the host/server: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'` (or `X-Frame-Options: DENY`), `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive `Permissions-Policy` that only allows the features the app uses (e.g. `microphone=(self)`).
- **Authentication and HTTP**
  - Prefer `HttpOnly`, `Secure`, `SameSite` cookies for session and refresh tokens. **MUST NOT** store tokens or sensitive data in `localStorage`, `sessionStorage`, or IndexedDB.
  - The auth interceptor **MUST** only attach credentials to requests for our own API origin (check against the configured base URL), never to third-party URLs.
  - Keep `HttpClient`'s XSRF protection on (`withXsrfConfiguration` if cookie/header names differ from the defaults). Don't disable it with `withNoXsrfProtection()`.
  - **MUST** use HTTPS for every request and asset. No mixed content, no hardcoded `http://` URLs.
  - **MUST NOT** put tokens, passwords, or personal data in URLs or query strings; they leak into logs, history, and `Referer` headers.
- **Authorization and validation**
  - Route guards and hidden UI are for user experience only. Every permission check and every input validation **MUST** also be enforced by the server.
  - Validate and type-check API responses at the boundary for anything security-relevant; don't trust that the shape matches the TypeScript type.
  - Prevent open redirects: only follow `returnUrl`/redirect params that are relative app paths (start with `/`, not `//` or a scheme), and navigate with `Router`, not `window.location`.
- **SSR (if enabled)**
  - Configure the allowed hosts list for the server app engine so host-header values can't be abused for SSRF.
  - **MUST NOT** put secrets or per-user private data in `TransferState`; it's serialized into the HTML.