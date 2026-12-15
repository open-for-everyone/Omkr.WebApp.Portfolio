import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslatePipe } from '@ngx-translate/core';
import { LoadingStateComponent } from '../loading-state/loading-state.component';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  imports: [CommonModule, LoadingStateComponent, TranslatePipe],
  selector: 'app-robots',
  templateUrl: './robots.component.html',
  styleUrls: ['./robots.component.css']
})
export class RobotsComponent implements OnInit {
  content = '';
  loading = true;
  error = false;
  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    this.http.get('/robots.txt', { responseType: 'text' }).subscribe({
      next: text => { this.content = text; this.loading = false; },
      // The message is translated in the template, so it follows a language switch.
      error: () => { this.error = true; this.content = ''; this.loading = false; }
    });
  }
}
