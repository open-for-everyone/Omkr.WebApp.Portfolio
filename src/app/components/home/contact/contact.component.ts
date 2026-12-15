import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { fadeInOut } from 'src/app/models/animations/animations';
import { AnalyticService } from 'src/app/services/Analytics/analytic.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ContactService } from 'src/app/services/message/contact.service';
import { ContactMessage } from 'src/app/models/general/contact-message';
import { HttpClient } from '@angular/common/http';
import { silentHttpContext } from 'src/app/interceptors/loading.interceptor';
import { catchError, debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { Observable, Subject, of, takeUntil } from 'rxjs';
import { MatAutocompleteTrigger } from '@angular/material/autocomplete';
import { ConsentService } from 'src/app/services/general/consent.service';
import { ProfileService } from 'src/app/services/content/profile.service';
import { DEFAULT_PROFILE } from 'src/app/models/content/site-content.defaults';
import { SiteProfile } from 'src/app/models/content/site-content.model';
import { I18nService } from 'src/app/services/general/i18n.service';

interface Place { display_name: string; lat: string; lon: string }

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-contact',
  templateUrl: './contact.component.html',
  styleUrls: ['./contact.component.css'],
  animations: [fadeInOut]
})
export class ContactComponent implements OnInit, OnDestroy {
  /** Contact details are admin-managed; the direct-email link used to be a hardcoded address. */
  profile: SiteProfile = DEFAULT_PROFILE;
  private readonly destroyed$ = new Subject<void>();

  form!: FormGroup;
  submitting = false;
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  // search state
  searchControl = new FormControl<string | Place>('');
  options$: Observable<Place[]> = of([]);
  selectedDisplay?: string;
  isPinned = false;
  selectionSource: 'search' | 'gps' | 'auto' | undefined;
  pulse = false;
  lastErrorSummary = '';
  /** Outcome of the last send, shown inline: a toast alone vanished before many visitors saw it. */
  sendState: 'idle' | 'sent' | 'error' = 'idle';
  readonly messageMinLength = 10;

  @ViewChild(MatAutocompleteTrigger) autoTrigger?: MatAutocompleteTrigger;
  @ViewChild('searchEl') searchEl?: ElementRef<HTMLInputElement>;
  @ViewChild('formEl') formEl?: ElementRef<HTMLFormElement>;
  @ViewChild('resultEl') resultEl?: ElementRef<HTMLElement>;

  // type for Nominatim place
  displayFn = (p?: Place | string) => typeof p === 'string' ? p : (p?.display_name ?? '');

  constructor(
    public analyticsService: AnalyticService,
    private fb: FormBuilder,
    private contactService: ContactService,
    private snackBar: MatSnackBar,
    private http: HttpClient,
    private consent: ConsentService,
    private profileService: ProfileService,
    private cdr: ChangeDetectorRef,
    public i18n: I18nService,
  ) {}

  get mailtoHref(): string {
    return `mailto:${this.profile.email}`;
  }

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  ngOnInit(): void {
    this.profileService.profile$
      .pipe(takeUntil(this.destroyed$))
      .subscribe((profile) => (this.profile = profile));

    this.form = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      message: ['', [Validators.required, Validators.minLength(this.messageMinLength)]]
    });

    // reactive search options via Nominatim
    this.options$ = this.searchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(q => {
        const query = typeof q === 'string' ? q : q?.display_name;
        if (!query || query.trim().length < 3) {
          return of([]);
        }
        // Place names come back in the visitor's language (Nominatim honours `accept-language`).
        const url =
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}` +
          `&accept-language=${encodeURIComponent(this.i18n.locale)}`;
        return this.http.get<Place[]>(url, { context: silentHttpContext() }).pipe(catchError(() => of([])));
      })
    );

    // Removed auto geolocation; will request only on explicit user action with consent
  }

  /** Whether the visitor has allowed location sharing, so the UI can offer the right next step. */
  get locationAllowed(): boolean {
    return this.consent.isAllowed('geolocation');
  }

  /** Opens the consent panel from wherever a location-dependent feature is blocked. */
  openConsent(): void {
    this.consent.openPreferences();
  }

  get mapUrl(): string | null {
    if (this.latitude != null && this.longitude != null) {
      const lat = this.latitude.toFixed(6);
      const lng = this.longitude.toFixed(6);
      return `https://www.openstreetmap.org/export/embed.html?bbox=${(+lng - 0.01).toFixed(6)}%2C${(+lat - 0.01).toFixed(6)}%2C${(+lng + 0.01).toFixed(6)}%2C${(+lat + 0.01).toFixed(6)}&layer=mapnik&marker=${lat}%2C${lng}`;
    }
    return null;
  }

  pickPlace(opt: Place) {
    if (this.isPinned) {
      this.toast('Contact.Toast.Pinned', 3000);
      // keep control value for visual, but don't move marker
      this.searchControl.setValue(opt);
      return;
    }
    this.selectedDisplay = opt.display_name;
    this.latitude = parseFloat(opt.lat);
    this.longitude = parseFloat(opt.lon);
    this.searchControl.setValue(opt);
    this.selectionSource = 'search';
    this.triggerPulse();
    this.autoTrigger?.closePanel();
    this.searchEl?.nativeElement.blur();
  }

  togglePin() {
    this.isPinned = !this.isPinned;
    this.toast(this.isPinned ? 'Contact.Toast.PinOn' : 'Contact.Toast.PinOff', 2000);
  }

  useMyLocation() {
    if (!this.consent.isAllowed('geolocation')) {
      // Telling someone to use the cookie banner is useless once they have answered it — it never
      // comes back on its own. Offer the way back instead, and carry on where they left off.
      this.snackBar
        .open(this.i18n.t('Contact.Toast.LocationOff'), this.i18n.t('Contact.Toast.OpenSettings'), { duration: 8000 })
        .onAction()
        .subscribe(() => this.consent.openPreferences());
      return;
    }
    if (!navigator.geolocation) {
      this.toast('Contact.Toast.NoGeolocation', 3000);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (this.isPinned) {
          this.toast('Contact.Toast.Pinned', 3000);
          return;
        }
        this.latitude = pos.coords.latitude;
        this.longitude = pos.coords.longitude;
        this.accuracy = pos.coords.accuracy;
        // No stored label: `selectionLabel` names it in whichever language is active.
        this.selectedDisplay = undefined;
        this.selectionSource = 'gps';
        this.triggerPulse();
      },
      () => this.toast('Contact.Toast.LocationFailed', 3000),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 60000 }
    );
  }

  /** Characters typed so far, for the counter under the message field. */
  get messageLength(): number {
    const value = this.form?.get('message')?.value;
    return typeof value === 'string' ? value.length : 0;
  }

  /** From the "sent" panel back to an empty form. */
  startOver(): void {
    this.sendState = 'idle';
    this.lastErrorSummary = '';
    this.form.reset();
    this.cdr.detectChanges();
    this.formEl?.nativeElement.querySelector<HTMLElement>('input, textarea')?.focus();
  }

  get selectionLabel(): string {
    if (this.selectedDisplay && this.selectedDisplay.trim().length > 0) {
      return this.selectedDisplay;
    }
    if (this.selectionSource === 'gps') {
      return this.i18n.t('Contact.Map.CurrentLocation');
    }
    if (this.latitude != null && this.longitude != null) {
      return `${this.latitude.toFixed(5)}, ${this.longitude.toFixed(5)}`;
    }
    return '—';
  }

  clearSelection() {
    this.isPinned = false;
    this.selectedDisplay = undefined;
    this.selectionSource = undefined;
    this.latitude = undefined;
    this.longitude = undefined;
    this.accuracy = undefined;
    this.searchControl.setValue('');
    this.triggerPulse();
    // close panel and blur input to avoid overlay overlapping footer
    this.autoTrigger?.closePanel();
    this.searchEl?.nativeElement.blur();
  }

  /** A snackbar with a translated message and a translated Close action. */
  private toast(key: string, duration: number): void {
    this.snackBar.open(this.i18n.t(key), this.i18n.t('Common.Close'), { duration });
  }

  /** The visible label of a form control, for the screen-reader error summary. */
  private fieldLabel(control: string): string {
    const keys: Record<string, string> = {
      name: 'Contact.Field.Name',
      email: 'Contact.Field.Email',
      message: 'Contact.Field.Message',
    };
    return keys[control] ? this.i18n.t(keys[control]) : control;
  }

  private triggerPulse() {
    this.pulse = false;
    requestAnimationFrame(() => {
      this.pulse = true;
      setTimeout(() => (this.pulse = false), 700);
    });
  }

  submit(): void {
    if (this.form.invalid || this.submitting) {
      this.form.markAllAsTouched();
      // Build simple summary of first invalid control for assertive live region
      const firstInvalidKey = Object.keys(this.form.controls).find(k => this.form.get(k)?.invalid);
      if(firstInvalidKey){
        const ctrl = this.form.get(firstInvalidKey);
        if(ctrl?.errors){
          const field = this.fieldLabel(firstInvalidKey);
          if(ctrl.errors['required']) this.lastErrorSummary = this.i18n.t('Contact.Error.FieldRequired', { field });
          else if(ctrl.errors['email']) this.lastErrorSummary = this.i18n.t('Contact.Error.EmailInvalidSummary');
          else if(ctrl.errors['minlength']) this.lastErrorSummary = this.i18n.t('Contact.Error.FieldTooShort', { field });
        }
        // Take the visitor to the field that needs fixing instead of leaving them to find it.
        this.formEl?.nativeElement
          .querySelector<HTMLElement>(`[formcontrolname="${firstInvalidKey}"]`)
          ?.focus();
      }
      return;
    }
    this.lastErrorSummary = '';

    const payload: ContactMessage = {
      name: this.form.value.name,
      email: this.form.value.email,
      message: this.form.value.message,
      location: {
        latitude: this.latitude,
        longitude: this.longitude,
        accuracy: this.accuracy
      },
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      createdAt: new Date().toISOString(),
      source: 'portfolio'
    };

    this.submitting = true;
    this.contactService.submit(payload).subscribe({
      next: () => {
        this.form.reset();
        this.sendState = 'sent';
        this.cdr.detectChanges();
        // Move focus onto the confirmation, or it is lost with the form that just disappeared.
        this.resultEl?.nativeElement.focus();
      },
      error: () => {
        // The typed message is kept, so Retry resends it as-is.
        this.sendState = 'error';
      }
    }).add(() => {
      this.submitting = false;
    });
  }
}
