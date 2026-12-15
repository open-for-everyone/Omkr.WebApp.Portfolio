import { ChangeDetectionStrategy, Component, HostListener, OnDestroy, OnInit, ViewChild, ViewContainerRef } from '@angular/core';
import { Title, Meta } from '@angular/platform-browser';
import { Router, ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { RuntimeConfigService } from './services/general/runtime-config.service';
import { I18nService } from './services/general/i18n.service';
import { Location } from '@angular/common';
import { CommandPaletteComponent, CommandItem } from './components/general/command-palette/command-palette.component';
import { environment } from 'src/environments/environment';
import { Subject, takeUntil } from 'rxjs';

/** Command palette entries → translation keys. */
const PALETTE_LABELS = {
  home: 'Palette.GoHome',
  about: 'Palette.GoAbout',
  experience: 'Palette.GoExperience',
  contact: 'Palette.GoContact',
  blog: 'Palette.OpenBlog',
  admin: 'Palette.OpenAdmin',
  resume: 'Palette.DownloadResume',
  github: 'Palette.OpenGithub',
} as const;


import { VisitorDetail } from './models/admin/visitor/visitor-detail';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  selector: 'app-root',
  standalone: false,
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'Keshav Singh Portfolio';
  showBackToTop = false;
  paletteOpen = false;
  // Side dock state
  showQuickLinks = false;
  quickLinks = [
    { label: 'Home', targetId: 'homeHeader', icon: 'home' },
    { label: 'About', targetId: 'about', icon: 'person' },
    { label: 'Skills', targetId: 'skills', icon: 'psychology' },
    { label: 'Experience', targetId: 'experience', icon: 'work' },
    { label: 'Projects', targetId: 'projects', icon: 'apps' },
    { label: 'Contact', targetId: 'contact', icon: 'mail' },
    { label: 'Blog', href: environment.blogUrl, icon: 'article' },
    { label: 'Admin', href: environment.adminUrl, icon: 'admin_panel_settings' },
  ];
  confetti = false;
  private konamiIndex = 0;
  private readonly konami = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','b','a'];
  /** Set in ngOnDestroy, so async work that resolves later can bail out. */
  private destroyed = false;
  private readonly destroyed$ = new Subject<void>();
  private beforePrintHandler?: () => void;
  private afterPrintHandler?: () => void;
  visitorData: VisitorDetail={
    userAgent: '',
    browserName: '',
    browserVersion: '',
    cookiesEnabled: false,
    platform: '',
    language: ''
  };

  @ViewChild(CommandPaletteComponent) palette?: CommandPaletteComponent;
  @ViewChild('chatHost', { read: ViewContainerRef }) chatHost?: ViewContainerRef;

  constructor(private titleService: Title,
    private metaService: Meta,
    private translateService: TranslateService,
    private location: Location,
    private router: Router,
    private route: ActivatedRoute,
    private runtimeConfig: RuntimeConfigService,
    private i18n: I18nService) {
    /*
      No hard-coded language. `bootstrap()` applies the visitor's language synchronously — the
      shared `ks_lang` cookie, else the browser/system language — so the first paint is already in
      the right language, from the bundled assets/i18n file if the API is slow or down. Once the
      central runtime config has loaded, `init()` re-resolves with the site's admin policy
      (forceLocale, default) and starts the localisation client.

      Both steps fail soft: if the API is unreachable, ngx-translate still renders from the bundled
      assets/i18n base, so the site never shows raw key names.
    */
    this.i18n.bootstrap();
    this.runtimeConfig.load().subscribe(() => this.i18n.init().subscribe());

    this.visitorData = this.getVisitorInfo();
  }

  getVisitorInfo(): VisitorDetail {
    return {
      userAgent: navigator.userAgent,
      browserName: navigator.appName,
      browserVersion: navigator.appVersion,
      cookiesEnabled: navigator.cookieEnabled,
      platform: navigator.platform,
      language: navigator.language,
    };
  }

  scrollToTop(): void {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Toggle back-to-top visibility on scroll
  onWindowScroll = () => {
    this.showBackToTop = (window.scrollY || document.documentElement.scrollTop) > 400;
  };

  ngOnInit(): void {
    // The document title and meta description are set, translated, by AppRoutingModule via
    // SeoService. This component used to set the title too, from the untranslated route data.
    window.addEventListener('scroll', this.onWindowScroll, { passive: true });

    // Print handling: ensure readable light palette while preserving accent contrast
    this.beforePrintHandler = () => {
      document.body.classList.add('printing');
      // Provide print-specific CSS variables (fallback if not already set)
      document.body.style.setProperty('--print-bg', '#ffffff');
      document.body.style.setProperty('--print-fg', '#000000');
      // If high contrast mode, keep accent visible but ensure background still white
      if(document.body.classList.contains('high-contrast')){
        document.body.style.setProperty('--accent', '#0000aa');
      }
    };
    this.afterPrintHandler = () => {
      document.body.classList.remove('printing');
      document.body.style.removeProperty('--print-bg');
      document.body.style.removeProperty('--print-fg');
    };
    window.addEventListener('beforeprint', this.beforePrintHandler);
    window.addEventListener('afterprint', this.afterPrintHandler);

    // Initialize command palette items after first tick
    setTimeout(() => {
      // Labels are re-read whenever the language (or its strings) change, so the palette follows
      // the active language like the rest of the page.
      this.translateService
        .stream(Object.values(PALETTE_LABELS))
        .pipe(takeUntil(this.destroyed$))
        .subscribe((labels: Record<string, string>) => this.palette?.setCommands(this.commands(labels)));
      // Dynamically load chat widget to bypass template compilation issue
      this.loadChatWidget();
    });
  }

  private commands(labels: Record<string, string>): CommandItem[] {
    const label = (id: keyof typeof PALETTE_LABELS) => labels[PALETTE_LABELS[id]] ?? PALETTE_LABELS[id];
    return [
      { id:'home', label: label('home'), action: () => window.scrollTo({ top:0, behavior:'smooth' }) },
      { id:'about', label: label('about'), action: () => document.getElementById('about')?.scrollIntoView({ behavior:'smooth' }) },
      { id:'experience', label: label('experience'), action: () => document.getElementById('experience')?.scrollIntoView({ behavior:'smooth' }) },
      { id:'contact', label: label('contact'), action: () => document.getElementById('contact')?.scrollIntoView({ behavior:'smooth' }) },
      { id:'blog', label: label('blog'), hint: environment.blogUrl, action: () => window.open(environment.blogUrl, '_blank') },
      { id:'admin', label: label('admin'), hint: environment.adminUrl, action: () => window.open(environment.adminUrl, '_blank') },
      { id:'resume', label: label('resume'), action: () => { void this.router.navigateByUrl('/resume'); } },
      { id:'github', label: label('github'), hint: 'github.com/keshavsingh4522', action: () => window.open('https://github.com/keshavsingh4522', '_blank') },
    ];
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.destroyed$.next();
    this.destroyed$.complete();
    window.removeEventListener('scroll', this.onWindowScroll);
    if(this.beforePrintHandler){
      window.removeEventListener('beforeprint', this.beforePrintHandler);
    }
    if(this.afterPrintHandler){
      window.removeEventListener('afterprint', this.afterPrintHandler);
    }
  }

  // Keyboard shortcuts: Ctrl+K or /
  @HostListener('document:keydown', ['$event'])
  onKeydown(ev: KeyboardEvent){
    const isMac = navigator.platform.toUpperCase().includes('MAC');
    const ctrlOrCmd = isMac ? ev.metaKey : ev.ctrlKey;
    if((ctrlOrCmd && ev.key.toLowerCase() === 'k') || (!this.paletteOpen && ev.key === '/')){
      this.paletteOpen = !this.paletteOpen;
      ev.preventDefault();
    }

    // Konami code
    const expected = this.konami[this.konamiIndex];
    if(ev.key.toLowerCase() === expected.toLowerCase()){
      this.konamiIndex++;
      if(this.konamiIndex === this.konami.length){
        this.triggerConfetti();
        this.konamiIndex = 0;
      }
    } else {
      this.konamiIndex = 0;
    }
  }

  private async loadChatWidget(){
    if(!this.chatHost) return;
    try {
      const { ChatWidgetComponent } = await import('./components/general/chat-widget/chat-widget.component');
      // The import is async, so the component may be gone by the time it resolves — on a fast
      // navigation, or between tests. Creating into a destroyed injector throws NG0205, which used
      // to surface as a console error about a failure that had not actually happened.
      if(this.destroyed) return;
      this.chatHost.createComponent(ChatWidgetComponent);
    } catch (e){
      if(!this.destroyed) console.error('Failed to load chat widget', e);
    }
  }

  private triggerConfetti(){
    this.confetti = true;
    setTimeout(()=> this.confetti = false, 10000);
  }
}
