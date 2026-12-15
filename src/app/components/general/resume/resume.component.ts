import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnDestroy, OnInit } from '@angular/core';
import { Subject, takeUntil } from 'rxjs';
import { ResumeData } from 'src/app/models/resume/resume.model';
import { ProfileService } from 'src/app/services/content/profile.service';
import { ResumePdfTemplateService } from 'src/app/services/resume/resume-pdf-template.service';
import { ResumeService } from 'src/app/services/resume/resume.service';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from 'src/app/services/general/i18n.service';
import { LoadingStateComponent } from '../loading-state/loading-state.component';

/**
 * The printable CV at `/resume`.
 *
 * Two ways out of here: the browser's own print dialog, and a generated PDF. The PDF is built by
 * {@link ResumePdfTemplateService} rather than inline, which is what let its two loading bugs sit
 * unnoticed behind a catch block that told the visitor to use Print instead.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  imports: [CommonModule, LoadingStateComponent, TranslatePipe],
  selector: 'app-resume',
  templateUrl: './resume.component.html',
  styleUrls: ['./resume.component.css'],
})
export class ResumeComponent implements OnInit, OnDestroy {
  generating = false;
  /** Translation key of the last download status; rendered in the active language. */
  statusKey = '';
  data?: ResumeData;

  /** File name offered in the save dialog. Admin-managed, with a sensible built-in default. */
  private fileName = 'Keshav_Singh_CV.pdf';

  private readonly destroyed$ = new Subject<void>();

  constructor(
    private resumeService: ResumeService,
    private pdf: ResumePdfTemplateService,
    private profile: ProfileService,
    private i18n: I18nService,
  ) {}

  get isHindi(): boolean {
    return this.i18n.locale === 'hi';
  }

  ngOnInit(): void {
    this.resumeService
      .get()
      .pipe(takeUntil(this.destroyed$))
      .subscribe((data) => (this.data = data));

    this.profile.profile$
      .pipe(takeUntil(this.destroyed$))
      .subscribe((profile) => (this.fileName = profile.resumeFileName));
  }

  ngOnDestroy(): void {
    this.destroyed$.next();
    this.destroyed$.complete();
  }

  print(): void {
    window.print();
  }

  trackExp(_index: number, item: ResumeData['experience'][number]): string {
    return `${item.role}-${item.company}-${item.dateRange}`;
  }

  async downloadPdf(): Promise<void> {
    if (!this.data) {
      this.statusKey = 'Resume.StillLoading';
      return;
    }

    this.generating = true;
    this.statusKey = 'Resume.GeneratingPdf';

    try {
      await this.pdf.download(this.data, this.fileName);
      this.statusKey = 'Resume.Ready';
    } catch (error) {
      console.error('PDF generation failed', error);
      this.statusKey = 'Resume.Failed';
    } finally {
      this.generating = false;
    }
  }
}
