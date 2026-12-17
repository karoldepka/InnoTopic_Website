import {
  Component,
  Input,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TopicSkillComponent } from '../../topic-skills/topic-skill/topic-skill.component';
import { TopicCategory } from '../../TopicFriendsShared3/topics-core/topics';
import { topicCategoriesArray } from '../../TopicFriendsShared3/topics-core/topics-data';
import { TopicsService } from '../../TopicFriendsShared3/topics-core/topics.service';
import {
  getDictionaryValuesAsArray,
  setIdsFromKeys,
} from '../../utils/dictionary-utils';

import { groupByKeepingOrder } from '../../utils/utils';
import { FeatureFlagsService, WorkProjectSkillsLayout } from '../../shared/feature-flags/feature-flags.service';

@Component({
  selector: 'app-work-experience-list',
  standalone: true,
  imports: [CommonModule, TopicSkillComponent],
  templateUrl: './work-experience-list.component.html',
  styleUrls: ['./work-experience-list.component.sass']
})
export class WorkExperienceListComponent implements OnInit {

  public topicCategoriesArray = topicCategoriesArray

  @Input() experienceByName!: any

  @Input() showIcons!: boolean

  /** Overrides the "Work projects: skills layout" setting. */
  @Input() fixedLayout?: WorkProjectSkillsLayout

  protected get layout(): WorkProjectSkillsLayout {
    return this.fixedLayout ?? this.flagsService.workProjectSkillsLayout()
  }

  experienceArr!: any

  byCategory = []
  experienceByCategory = {}

  constructor(
    public topicsService: TopicsService,
    protected flagsService: FeatureFlagsService,
  ) {
  }

  ngOnInit() {
    // console.log('this.experience', this.experienceByName)
    const experienceArr = getDictionaryValuesAsArray(this.experienceByName).map((exp: any) => {
      // console.log('this.experience exp', exp)
      exp.topic = this.topicsService.getTopicById(exp.topicId)
      exp.category = exp.topic.category
      return exp
    })
    this.experienceArr = this.inCategoryOrder(experienceArr)
    const experienceByCategory = groupByKeepingOrder(experienceArr, 'category');
    this.byCategory = getDictionaryValuesAsArray(
      setIdsFromKeys(experienceByCategory)
    ) // .sortBy(group => this.experience.indexOf(group[0]))
    this.experienceByCategory = experienceByCategory // .sortBy(group => this.experience.indexOf(group[0]))
    // console.log('this.byCategory', this.byCategory)
  }

  /** The flat layout's order: the same as the grouped layouts', then any topic without a category. */
  private inCategoryOrder(experienceArr: any[]) {
    const categorized = topicCategoriesArray
      .flatMap(category => category.topicsArray)
      .map(topic => this.experienceByName?.[topic.name])
      .filter(exp => exp)
    return [...new Set([...categorized, ...experienceArr])]
  }

  categoryTitle(key: string) {
    return (key as any).replaceAll('_', ' ')
  }

  /** Where a category's indent line leads: its label, scrolled into view and briefly outlined. */
  showCategoryLabel(label: HTMLElement) {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    label.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'nearest' })
    label.animate(
      [
        { outline: '2px solid currentColor', outlineOffset: '2px' },
        { outline: '2px solid transparent', outlineOffset: '2px' },
      ],
      { duration: smooth ? 900 : 1, easing: 'ease-out' },
    )
  }

  hasExperienceInCategory(category: TopicCategory) {
    let experienceByCat = (this.experienceByCategory as any)[category.name];
    // console.log('hasExperienceInCategory', arguments, this.experienceByCategory)
    // return true
    return experienceByCat // FIXME
    // this.byCategory.
  }
}
